import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useCallback, useEffect, useState} from 'react';
import {useLocation} from 'react-router';
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
import {memberPaths, proposalPath} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type Source = {label: string; url: string};

type AdminEdit = {
  id: string;
  note: string | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  at: string;
};

type MyProposal = {
  id: string;
  society: {id: string; name: string};
  title: string;
  summary: string;
  rationale: string;
  requestedAction: string;
  sources: Source[];
  showName: boolean;
  status: 'draft' | 'pending_review' | 'open' | 'closed' | 'rejected';
  rejectionReason: string | null;
  adminEdits: AdminEdit[];
};

type MineResponse = {
  isProposer: boolean;
  societies: Array<{id: string; name: string}>;
  limits: {maxActive: number; active: number};
  proposals: MyProposal[];
};

type Form = {
  societyId: string;
  title: string;
  summary: string;
  rationale: string;
  requestedAction: string;
  sources: string;
  showName: boolean;
};

const statusKeys: Record<MyProposal['status'], MessageKey> = {
  draft: 'newProposal.statusDraft',
  pending_review: 'newProposal.statusPending',
  open: 'newProposal.statusOpen',
  closed: 'newProposal.statusClosed',
  rejected: 'newProposal.statusRejected',
};

const statusVariant = {
  draft: 'neutral',
  pending_review: 'warning',
  open: 'success',
  closed: 'neutral',
  rejected: 'error',
} as const;

const fieldKeys: Record<string, MessageKey> = {
  title: 'newProposal.fieldTitleShort',
  summary: 'newProposal.fieldSummaryShort',
  rationale: 'newProposal.fieldRationaleShort',
  requestedAction: 'newProposal.fieldActionShort',
  sources: 'newProposal.fieldSourcesShort',
};

const emptyForm: Form = {societyId: '', title: '', summary: '', rationale: '', requestedAction: '', sources: '', showName: false};

function formatValue(value: unknown) {
  if (Array.isArray(value)) return value.map(item => (item as Source).url).join(', ');
  return String(value ?? '');
}

function sourcesToText(sources: Source[]) {
  return sources.map(source => `${source.label} | ${source.url}`).join('\n');
}

function parseSources(text: string) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [first, ...rest] = line.split('|');
    return rest.length > 0
      ? {label: first.trim(), url: rest.join('|').trim()}
      : {label: '', url: line};
  });
}

export default function ProposalNewPage() {
  const copy = useCopy();
  const {state} = useLocation();
  const [origin, setOrigin] = useState<{originIssue: {workspaceId: string; issueId: string}; societyId: string} | null>(state ?? null);
  const {isSignedIn, isLoading: isSessionLoading} = useMemberSession();
  const [data, setData] = useState<MineResponse | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/member/my-proposals', {credentials: 'same-origin', cache: 'no-store'});
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? copy.t('newProposal.loadError'));
      const mine = body as MineResponse;
      setData(mine);
      setForm(current => current.societyId || mine.societies.length === 0 ? current : {
        ...current,
        societyId: mine.societies.find(society => society.id === origin?.societyId)?.id ?? mine.societies[0].id,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.t('newProposal.loadError'));
    }
  }, [copy, origin]);

  useEffect(() => {
    if (isSignedIn) void load();
  }, [isSignedIn, load]);

  async function send(url: string, method: string, payload: unknown, success: string) {
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? copy.t('newProposal.actionError'));
      setNotice(success);
      await load();
      return body.proposal as MyProposal;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.t('newProposal.actionError'));
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function saveDraft() {
    const payload = {
      ...(editingId ? {id: editingId} : {}),
      ...(!editingId && origin && origin.societyId === form.societyId ? {originIssue: origin.originIssue} : {}),
      societyId: form.societyId,
      title: form.title,
      summary: form.summary,
      rationale: form.rationale,
      requestedAction: form.requestedAction,
      sources: parseSources(form.sources),
      showName: form.showName,
    };
    const saved = await send('/api/member/proposals', editingId ? 'PUT' : 'POST', payload, copy.t('newProposal.draftSaved'));
    if (saved) {
      setEditingId(saved.id);
      setOrigin(null);
    }
    return saved;
  }

  async function submitForReview(id: string, fromForm = false) {
    const saved = await send('/api/member/proposals/submit', 'POST', {id}, copy.t('newProposal.submitted'));
    if (saved && (fromForm || id === editingId)) {
      setEditingId(null);
      setForm(current => ({...emptyForm, societyId: current.societyId}));
    }
  }

  async function saveAndSubmit() {
    const saved = await saveDraft();
    if (saved) await submitForReview(saved.id, true);
  }

  function startEdit(proposal: MyProposal) {
    setEditingId(proposal.id);
    setForm({
      societyId: proposal.society.id,
      title: proposal.title,
      summary: proposal.summary,
      rationale: proposal.rationale,
      requestedAction: proposal.requestedAction,
      sources: sourcesToText(proposal.sources),
      showName: proposal.showName,
    });
    setNotice('');
    setError('');
  }

  function resetForm() {
    setEditingId(null);
    setForm({...emptyForm, societyId: data?.societies[0]?.id ?? ''});
  }

  if (!isSessionLoading && !isSignedIn) {
    return (
      <MemberPage
        eyebrow={copy.t('newProposal.eyebrow')}
        title={copy.t('newProposal.signInTitle')}
        backHref={memberPaths.proposals}
        backLabel={copy.t('newProposal.allProposals')}>
        <EmptyState
          headingLevel={2}
          icon="check"
          title={copy.t('newProposal.needAccount')}
          description={copy.t('newProposal.needAccountBody')}
          actions={<Button label={copy.t('common.signIn')} variant="primary" href={memberPaths.join} />}
        />
      </MemberPage>
    );
  }

  const canCreate = data?.isProposer === true && data.limits.active < data.limits.maxActive;
  const showForm = data?.isProposer === true && (editingId !== null || canCreate);

  return (
    <MemberPage
      eyebrow={copy.t('newProposal.eyebrow')}
      title={copy.t('newProposal.title')}
      description={copy.t('newProposal.description')}
      backHref={memberPaths.proposals}
      backLabel={copy.t('newProposal.allProposals')}>
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}

      {data !== null && !data.isProposer && (
        <Banner
          status="info"
          title={copy.t('newProposal.noRoleTitle')}
          description={copy.t('newProposal.noRoleBody')}
        />
      )}

      {data?.isProposer === true && !showForm && (
        <Banner
          status="warning"
          title={copy.t('newProposal.limitTitle', {count: data.limits.maxActive})}
          description={copy.t('newProposal.limitBody')}
        />
      )}

      {showForm && data && (
        <Card padding={6}>
          <VStack gap={4} hAlign="start" width="100%" maxWidth={680}>
            <Heading level={2}>{copy.t(editingId ? 'newProposal.editTitle' : 'newProposal.newTitle')}</Heading>
            <Selector
              label={copy.t('newProposal.society')}
              value={form.societyId}
              onChange={value => setForm({...form, societyId: value ?? ''})}
              options={data.societies.map(society => ({value: society.id, label: society.name}))}
              isRequired
            />
            <TextInput width="100%"
              label={copy.t('newProposal.fieldTitle')}
              value={form.title}
              onChange={value => setForm({...form, title: value})}
              description={copy.t('newProposal.fieldTitleDescription')}
              isRequired
            />
            <TextArea width="100%"
              label={copy.t('newProposal.fieldSummary')}
              value={form.summary}
              onChange={value => setForm({...form, summary: value})}
              description={copy.t('newProposal.fieldSummaryDescription')}
              rows={2}
              maxLength={300}
            />
            <TextArea width="100%"
              label={copy.t('newProposal.fieldRationale')}
              value={form.rationale}
              onChange={value => setForm({...form, rationale: value})}
              description={copy.t('newProposal.fieldRationaleDescription')}
              rows={6}
              maxLength={3000}
              isRequired
            />
            <TextArea width="100%"
              label={copy.t('newProposal.fieldAction')}
              value={form.requestedAction}
              onChange={value => setForm({...form, requestedAction: value})}
              description={copy.t('newProposal.fieldActionDescription')}
              rows={3}
              maxLength={600}
              isRequired
            />
            <TextArea width="100%"
              label={copy.t('newProposal.fieldSources')}
              value={form.sources}
              onChange={value => setForm({...form, sources: value})}
              description={copy.t('newProposal.fieldSourcesDescription')}
              rows={3}
              isRequired
            />
            <CheckboxInput
              label={copy.t('newProposal.showName')}
              description={copy.t('newProposal.showNameDescription')}
              value={form.showName}
              onChange={value => setForm({...form, showName: value})}
            />
            <HStack gap={2} wrap="wrap">
              <Button label={copy.t('newProposal.saveDraft')} isDisabled={isBusy} onClick={() => void saveDraft()} />
              <Button label={copy.t('newProposal.saveSubmit')} variant="primary" isDisabled={isBusy} onClick={() => void saveAndSubmit()} />
              {editingId && <Button label={copy.t('newProposal.discard')} variant="secondary" isDisabled={isBusy} onClick={resetForm} />}
            </HStack>
            <Text type="label" color="secondary">
              {copy.t('newProposal.limitNote', {count: data.limits.maxActive})}
            </Text>
          </VStack>
        </Card>
      )}

      {data !== null && data.proposals.length > 0 && (
        <VStack gap={4} width="100%">
          <Heading level={2}>{copy.t('newProposal.mine')}</Heading>
          {data.proposals.map(proposal => (
            <Card key={proposal.id} padding={5}>
              <VStack gap={3} hAlign="start" width="100%">
                <HStack gap={2} wrap="wrap" vAlign="center">
                  <Badge label={copy.t(statusKeys[proposal.status])} variant={statusVariant[proposal.status]} />
                  <Badge label={proposal.society.name} variant="neutral" />
                </HStack>
                <Text size="lg" weight="semibold">{proposal.title}</Text>
                <Text as="p" color="secondary">{proposal.summary}</Text>

                {proposal.status === 'rejected' && proposal.rejectionReason && (
                  <Banner status="error" title={copy.t('newProposal.rejectReason')} description={proposal.rejectionReason} />
                )}
                {proposal.adminEdits.length > 0 && (
                  <VStack gap={2} hAlign="start" width="100%">
                    <Text type="label" color="accent">{copy.t('newProposal.adminEdits')}</Text>
                    {proposal.adminEdits.map(edit => (
                      <Card key={edit.id} padding={4} variant="muted">
                        <VStack gap={1} hAlign="start">
                          <Text type="label" color="secondary">{copy.date(edit.at)}{edit.note ? ` · ${edit.note}` : ''}</Text>
                          {Object.keys(edit.after).map(key => (
                            <VStack key={key} gap={0.5} hAlign="start">
                              <Text weight="medium">{fieldKeys[key] ? copy.t(fieldKeys[key]) : key}</Text>
                              <Text type="supporting" color="secondary">{copy.t('newProposal.before', {value: formatValue(edit.before[key])})}</Text>
                              <Text type="supporting">{copy.t('newProposal.after', {value: formatValue(edit.after[key])})}</Text>
                            </VStack>
                          ))}
                        </VStack>
                      </Card>
                    ))}
                  </VStack>
                )}

                <HStack gap={2} wrap="wrap">
                  {(proposal.status === 'draft' || proposal.status === 'rejected') && (
                    <Button label={copy.t('newProposal.edit')} isDisabled={isBusy} onClick={() => startEdit(proposal)} />
                  )}
                  {(proposal.status === 'draft' || proposal.status === 'rejected') && (
                    <Button
                      label={copy.t(proposal.status === 'rejected' ? 'newProposal.resubmit' : 'newProposal.submit')}
                      variant="primary"
                      isDisabled={isBusy}
                      onClick={() => void submitForReview(proposal.id)}
                    />
                  )}
                  {(proposal.status === 'open' || proposal.status === 'closed') && (
                    <Button label={copy.t('newProposal.publicPage')} href={proposalPath(proposal.id)} />
                  )}
                </HStack>
              </VStack>
            </Card>
          ))}
        </VStack>
      )}
    </MemberPage>
  );
}
