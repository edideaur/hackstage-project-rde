import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Selector} from '@astryxdesign/core/Selector';
import {Table} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useState} from 'react';
import type {ImportSummary, MoneyData} from '../../shared/royalty';
import {useCopy, type MessageKey} from '../i18n/provider';
import {StatementRows} from './catalogue';
import {demoFile, royaltyRequest} from './data';
import {amount} from './overview';

type SettingsProps = {data: MoneyData; demo: boolean; memberId: string; reload: () => void};
type Kind = ImportSummary['kind'];

export function MoneySettings({data, demo, memberId, reload}: SettingsProps) {
  const copy = useCopy();
  const {workspace, connection, imports} = data;
  const personal = workspace.kind === 'artist_self';
  const owner = workspace.role === 'owner';
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<Kind>('statement');
  const [reviewId, setReviewId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [memberCode, setMemberCode] = useState('');
  const [workId, setWorkId] = useState<string>();
  const currentReview = imports.find(entry => entry.id === reviewId);
  const codes: Record<ImportSummary['status'], MessageKey> = {
    confirmed: 'money.confirmed', review: 'money.review', failed: 'money.failed',
  };

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      reload();
      setNotice(copy.t('money.saved'));
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function upload(selected: File, type: Kind) {
    const form = new FormData();
    form.set('workspaceId', workspace.id);
    form.set('kind', type);
    form.set('file', selected);
    const {id} = await royaltyRequest<{id: string}>('imports', 'POST', form);
    setReviewId(id);
    setFile(null);
  }

  const fixtures: {id: string; kind: Kind; label: MessageKey}[] = personal
    ? [{id: 'artist', kind: 'statement', label: 'money.demoStatement'}]
    : [
      ...(owner ? [{id: 'repertoire', kind: 'repertoire', label: 'money.demoRepertoire'} as const] : []),
      {id: 'label', kind: 'statement', label: 'money.demoStatement'},
      {id: 'pdf', kind: 'statement', label: 'money.demoPdf'},
    ];

  return <VStack gap={6} width="100%">
    {error && <Banner status="error" title={error} />}
    {notice && <Text role="status">{notice}</Text>}
    {busy && <ProgressBar isIndeterminate label={copy.t('common.loading')} />}
    <Card padding={5} width="100%">
      <VStack gap={3} hAlign="start">
        <Heading level={2}>{copy.t('money.connection')}</Heading>
        {connection ? <>
          {connection.synthetic && <Text color="accent" type="label">{copy.t('money.demo')}</Text>}
          <Text weight="semibold">{connection.account} · {copy.t(`money.${connection.kind}`)}</Text>
          <Text>{copy.t('money.capabilities', {
            channels: connection.capabilities.channels, claims: connection.capabilities.claims,
          })}</Text>
          <Text color="secondary">{copy.t(connection.capabilities.revenue ? 'money.withRevenue' : 'money.channelOnly')}</Text>
          {owner && <Button label={copy.t('money.disconnect')} isDisabled={busy}
            onClick={() => void run(() => royaltyRequest('connection', 'DELETE', {workspaceId: workspace.id}))} />}
        </> : <>
          <Text>{copy.t('money.connectionMissing')}</Text>
          {!demo && <Text color="secondary">{copy.t('money.connectionUnavailable')}</Text>}
          {demo && owner && <Button label={copy.t('money.demoConnect')} variant="primary" isDisabled={busy}
            onClick={() => void run(() => royaltyRequest('connection', 'POST', {workspaceId: workspace.id}))} />}
        </>}
      </VStack>
    </Card>
    <VStack gap={3} hAlign="start" width="100%">
      <Heading level={2}>{copy.t('money.imports')}</Heading>
      {!personal && owner && <Selector label={copy.t('money.importType')} value={kind} onChange={value => {
        setKind(value === 'repertoire' ? 'repertoire' : 'statement');
        setFile(null);
      }} options={[
        {value: 'statement', label: copy.t('money.statement')}, {value: 'repertoire', label: copy.t('money.repertoire')},
      ]} />}
      <FileInput label={copy.t('money.file')} value={file} onChange={value => setFile(value instanceof File ? value : null)}
        accept={kind === 'repertoire' ? '.csv' : '.csv,.pdf'} maxSize={2 * 1024 * 1024} isDisabled={busy} />
      <Button label={copy.t('money.upload')} variant="primary" isDisabled={!file || busy}
        onClick={() => { if (file) void run(() => upload(file, kind)); }} />
      {demo && <VStack gap={2} hAlign="start">
        <Text color="accent" type="label">{copy.t('money.demo')}</Text>
        {fixtures.map(fixture => <HStack key={fixture.id} wrap="wrap" vAlign="center" gap={2}>
          <Button label={copy.t(fixture.label)} isDisabled={busy}
            onClick={() => void run(async () => upload(await demoFile(fixture.id), fixture.kind))} />
          <Link href={`/api/royalty/demo-file?name=${fixture.id}`} download>{copy.t('money.download')}</Link>
        </HStack>)}
      </VStack>}
      {imports.length > 0 && <Table data={imports} idKey="id" density="compact" columns={[
        {key: 'name', header: copy.t('money.file'), renderCell: entry => <Button label={entry.name} variant="ghost" size="sm"
          onClick={() => setReviewId(entry.id)} />},
        {key: 'status', header: copy.t('money.status'), renderCell: entry => copy.t(codes[entry.status])},
      ]} />}
    </VStack>
    {currentReview && <Card width="100%" padding={5}>
      <VStack gap={3}>
        <Heading level={2}>{currentReview.name}</Heading>
        <Text>{copy.t(codes[currentReview.status])}{currentReview.synthetic ? ` · ${copy.t('money.demo')}` : ''}</Text>
        {currentReview.status === 'review' && <Text>{copy.t('money.importReview')}</Text>}
        {currentReview.review.errors.map((message, index) => <Text key={index} role="alert">{message}</Text>)}
        {currentReview.review.totalBani !== null && <Text weight="semibold">
          {copy.t('money.total')} · {amount(copy, currentReview.review.totalBani)}
        </Text>}
        {currentReview.review.lines.length > 0 && <StatementRows lines={currentReview.review.lines.map(line => ({
          ...line, importId: currentReview.id, file: currentReview.name,
        }))} />}
        {currentReview.review.works.length > 0 && <Table data={currentReview.review.works} idKey="id" density="compact" columns={[
          {key: 'id', header: 'ID'}, {key: 'title', header: copy.t('money.work')}, {key: 'iswc', header: 'ISWC'},
          {key: 'share', header: copy.t('money.share'), renderCell: row => row.share === null ? copy.t('money.unknown') : `${copy.number(row.share * 100)}%`},
        ]} />}
        {(owner || currentReview.kind === 'statement') && <HStack gap={2} wrap="wrap">
          {currentReview.status === 'review' && <Button label={copy.t('money.confirm')} variant="primary" isDisabled={busy}
            onClick={() => void run(() => royaltyRequest('imports', 'PATCH', {workspaceId: workspace.id, importId: currentReview.id}))} />}
          <Button label={copy.t('money.delete')} variant="destructive" isDisabled={busy} onClick={() => {
            if (window.confirm(copy.t('money.confirmDelete'))) {
              void run(() => royaltyRequest('imports', 'DELETE', {workspaceId: workspace.id, importId: currentReview.id}));
            }
          }} />
        </HStack>}
      </VStack>
    </Card>}
    {personal ? <VStack gap={2}>
      <Heading level={2}>{copy.t('money.myCode')}</Heading>
      <Text type="code" style={{overflowWrap: 'anywhere'}}>{memberId}</Text>
    </VStack> : owner && <VStack gap={3} hAlign="start">
      <Heading level={2}>{copy.t('money.access')}</Heading>
      <TextInput label={copy.t('money.memberCode')} value={memberCode} onChange={setMemberCode} autoComplete="off" />
      <Button label={copy.t('money.invite')} isDisabled={busy || !memberCode.trim()}
        onClick={() => void run(() => royaltyRequest('access', 'POST', {workspaceId: workspace.id,
          action: 'invite', memberId: memberCode.trim()}))} />
      {data.works.length > 0 && <>
        <Selector label={copy.t('money.work')} value={workId} onChange={value => setWorkId(value ?? undefined)}
          options={data.works.map(work => ({value: work.id, label: work.title}))} />
        <HStack gap={2} wrap="wrap">
          {(['share', 'revoke'] as const).map(action => <Button key={action}
            label={copy.t(action === 'share' ? 'money.shareWork' : 'money.revokeShare')}
            isDisabled={busy || !memberCode.trim() || !workId}
            onClick={() => void run(() => royaltyRequest('access', 'POST', {workspaceId: workspace.id,
              action, memberId: memberCode.trim(), workId}))} />)}
        </HStack>
      </>}
    </VStack>}
  </VStack>;
}
