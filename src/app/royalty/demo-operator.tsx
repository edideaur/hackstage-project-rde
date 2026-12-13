import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table} from '@astryxdesign/core/Table';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {signInPath} from '../../../gallery-navigation';
import type {DemoReviewItem, DemoReviewStatus} from '../../shared/demo-personas';
import {ApiError} from '../i18n/api-error';
import {useCopy, type MessageKey} from '../i18n/provider';
import {MemberPage} from '../members/ui';

const endpoint = '/api/demo/operator/review';
const statuses: Record<DemoReviewStatus, MessageKey> = {
  approved: 'money.operatorApproved',
  needs_review: 'money.operatorNeedsReview',
  changes_requested: 'money.operatorChanges',
};
const actions = [
  {id: 'save', label: 'money.operatorSave'},
  {id: 'request_changes', label: 'money.operatorReturn'},
  {id: 'approve', label: 'money.operatorApprove'},
] as const;
type ReviewState = Pick<DemoReviewItem, 'id' | 'summary' | 'status' | 'revision'>;

export default function DemoOperator() {
  const copy = useCopy();
  const [items, setItems] = useState<DemoReviewItem[]>();
  const [selectedId, setSelectedId] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const selected = items?.find(item => item.id === selectedId) ?? items?.[0];

  useEffect(() => {
    const request = new AbortController();
    void fetch(endpoint, {signal: request.signal, cache: 'no-store'}).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new ApiError(body.message, response.status, body.code);
      if (!request.signal.aborted) setItems(body.items);
    }).catch(cause => {
      if (!request.signal.aborted) setError(cause);
    });
    return () => request.abort();
  }, []);

  function apply(update: ReviewState, saved: boolean) {
    setItems(rows => rows?.map(row => row.id === update.id ? {...row, ...update} : row));
    setNotice(saved ? copy.t('money.saved') : '');
  }

  return <MemberPage eyebrow={copy.t('money.demo')} title={copy.t('money.operator')} description={copy.t('money.operatorIntro')}>
    {Boolean(error) && <Banner status="error" title={copy.errorText(error)}
      endContent={<Button label={copy.t('money.operatorSignIn')} href={signInPath} />} />}
    {!error && !items && <Text role="status">{copy.t('common.loading')}</Text>}
    {notice && <Text role="status">{notice}</Text>}
    {items && <Grid columns={{minWidth: 320, max: 2, repeat: 'fit'}} gap={6} width="100%" align="start">
      <VStack gap={3} width="100%">
        <Heading level={2}>{copy.t('money.operatorQueue')}</Heading>
        <Table data={items} idKey="id" density="compact" columns={[
          {key: 'title', header: copy.t('money.operatorSummary'), renderCell: item => <Button
            label={item.title} variant="ghost" aria-pressed={selected?.id === item.id}
            onClick={() => {setSelectedId(item.id); setNotice('');}} />},
          {key: 'status', header: copy.t('money.status'), renderCell: item => copy.t(statuses[item.status])},
        ]} />
      </VStack>
      {selected && <ReviewEditor key={selected.id} item={selected} apply={apply} />}
    </Grid>}
  </MemberPage>;
}

function ReviewEditor({item, apply}: {item: DemoReviewItem; apply: (update: ReviewState, saved: boolean) => void}) {
  const copy = useCopy();
  const [summary, setSummary] = useState(item.summary);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  async function save(action: typeof actions[number]['id']) {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: item.id, revision: item.revision, summary, action}),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409 && body.item) apply(body.item, false);
        throw new ApiError(body.message, response.status, body.code);
      }
      apply(body.item, true);
      setSummary(body.item.summary);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }

  return <VStack gap={3} width="100%" hAlign="start">
    <Heading level={2}>{item.title}</Heading>
    <Text color="secondary">{item.source} · {copy.t(statuses[item.status])}</Text>
    {item.citation && <VStack gap={1}>
      <Text as="p">„{item.citation.quote}”</Text>
      <Link href={`${item.sourceUrl.split('#')[0]}#page=${item.citation.page}`} isExternalLink>
        {copy.t('money.operatorSource', {page: item.citation.page})}
      </Link>
    </VStack>}
    <TextArea label={copy.t('money.operatorSummary')} value={summary} onChange={setSummary} rows={5}
      htmlMaxLength={1000} isDisabled={busy} width="100%" />
    {Boolean(error) && <Banner status="error" title={copy.errorText(error)} />}
    <HStack gap={2} wrap="wrap">
      {actions.map(action => <Button key={action.id} label={copy.t(action.label)}
        variant={action.id === 'approve' ? 'primary' : 'secondary'} isDisabled={busy || !summary.trim()}
        onClick={() => void save(action.id)} />)}
    </HStack>
  </VStack>;
}
