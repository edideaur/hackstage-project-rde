import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {RadioList, RadioListItem} from '@astryxdesign/core/RadioList';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useRef, useState} from 'react';
import {assembliesPath} from '../../quorum/navigation';
import {ApiError} from '../../i18n/api-error';
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
import {AskDocuments} from '../ask-documents';
import {AssemblyFeedback, type MyFeedback} from '../assembly-feedback';
import {BallotGuide} from '../ballot-guide';
import {assemblyPath, memberPaths} from '../navigation';
import {ProxyForm} from '../proxy-form';
import {useMemberSession} from '../session';
import {ShareMenu} from '../share';
import {MemberPage, MetaRow} from '../ui';

type Perspective = 'performer' | 'songwriter' | 'producer';

const choiceKeys: Record<'for' | 'against' | 'abstain', MessageKey> = {
  for: 'assembly.choiceFor',
  against: 'assembly.choiceAgainst',
  abstain: 'assembly.choiceAbstain',
};

type Citation = {page: number; quote: string; section?: string};

type AgendaItem = {
  id: string;
  order: number;
  title: string;
  summary: string;
  summaryLong: string;
  isPreGenerated?: boolean;
  impact: {performer: string | null; songwriter: string | null; producer: string | null};
  citations: Citation[];
  sourceUrl: string | null;
  counts: {for: number | null; against: number | null; abstain: number | null; total: number | null};
  myChoice: 'for' | 'against' | 'abstain' | null;
};

type DemoInfo = {
  mode: boolean;
  label: string;
  preGeneratedLabel: string;
};

type Assembly = {
  id: string;
  society: {id: string; name: string};
  title: string;
  date: string;
  place: string;
  proxyDeadline: string | null;
  proposalDeadline: string | null;
  status: string;
  isSample: boolean;
  proxyRules: {maxMembersPerHolder?: number | null; hasMemberCap?: boolean; note?: string; status?: string};
};

export default function AssemblyDetailPage({id}: {id: string}) {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [assembly, setAssembly] = useState<Assembly | null>(null);
  const [agenda, setAgenda] = useState<AgendaItem[]>([]);
  const [demo, setDemo] = useState<DemoInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [perspective, setPerspective] = useState<Perspective>('performer');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<MyFeedback | null>(null);
  const recordedViews = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    fetch(`/api/assembly?id=${encodeURIComponent(id)}`, {credentials: 'same-origin'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(copy.t('assembly.loadError'));
        return data as {assembly: Assembly; agenda: AgendaItem[]; demo?: DemoInfo; myFeedback?: MyFeedback | null};
      })
      .then(data => {
        if (!active) return;
        setAssembly(data.assembly);
        setAgenda(data.agenda);
        setDemo(data.demo ?? null);
        setFeedback(data.myFeedback ?? null);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : copy.t('assembly.loadError'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy, id]);

  // Counting "informed" only needs to know that a member opened an item, not how
  // long they stayed. We send it once per item per page session, without any vote
  // data, and ignore failures so sharing never blocks the agenda.
  function recordView(itemId: string) {
    if (!isSignedIn || recordedViews.current.has(itemId)) return;
    recordedViews.current.add(itemId);
    void fetch('/api/member/agenda-view', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({agendaItemId: itemId}),
    }).catch(() => {});
  }

  // One activation event per (member, kind, assembly); the server deduplicates.
  function recordEvent(kind: 'assembly_open' | 'guide_print') {
    if (!isSignedIn || !assembly) return;
    void fetch('/api/member/event', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({kind, assemblyId: assembly.id}),
    }).catch(() => {});
  }

  useEffect(() => {
    if (isSignedIn && assembly) recordEvent('assembly_open');
    // recordEvent is stable enough for one event per assembly and session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assembly?.id, isSignedIn]);

  function toggleExpanded(itemId: string) {
    const isOpening = !expanded.has(itemId);
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
    if (isOpening) recordView(itemId);
  }

  async function choose(itemId: string, choice: 'for' | 'against' | 'abstain') {
    setSaving(itemId);
    setError('');
    try {
      const response = await fetch('/api/member/intention', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({agendaItemId: itemId, choice}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setAgenda(current => current.map(item => item.id === itemId
        ? {...item, myChoice: data.myChoice, counts: data.counts}
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.t('assembly.saveIntentionError'));
    } finally {
      setSaving(null);
    }
  }

  async function clear(itemId: string) {
    setSaving(itemId);
    setError('');
    try {
      const response = await fetch(`/api/member/intention?agendaItemId=${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setAgenda(current => current.map(item => item.id === itemId
        ? {...item, myChoice: null, counts: data.counts}
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.t('assembly.clearIntentionError'));
    } finally {
      setSaving(null);
    }
  }

  if (isLoading) {
    return (
      <MemberPage eyebrow={copy.t('assembly.loadingEyebrow')} title={copy.t('assembly.loadingTitle')} description="">
        <Text color="secondary" role="status">{copy.t('assembly.loadingBody')}</Text>
      </MemberPage>
    );
  }

  if (!assembly) {
    return (
      <MemberPage
        eyebrow={copy.t('assembly.loadingEyebrow')}
        title={copy.t('assembly.notFoundTitle')}
        backHref={assembliesPath}
        backLabel={copy.t('assembly.allAssemblies')}>
        <EmptyState
          headingLevel={2}
          icon="calendar"
          title={copy.t('assembly.notFoundPage')}
          description={error || copy.t('assembly.notFoundBody')}
          actions={<Button label={copy.t('assembly.viewAssemblies')} href={assembliesPath} />}
        />
      </MemberPage>
    );
  }

  return (
    <MemberPage
      eyebrow={copy.t('assembly.eyebrow', {society: assembly.society.name})}
      title={assembly.title}
      description={copy.t('assembly.description')}
      backHref={assembliesPath}
      backLabel={copy.t('assembly.allAssemblies')}
      actions={
        <ShareMenu
          kind="assembly"
          title={assembly.title}
          society={assembly.society.name}
          path={assemblyPath(assembly.id)}
        />
      }>
      {assembly.isSample && (
        <Banner status="warning" title={copy.t('assembly.sampleTitle')} description={copy.t('assembly.sampleBody')} />
      )}
      {demo?.mode && (
        <Banner status="info" title={copy.t('assembly.demoTitle')} description={copy.t('assembly.demoBody')} />
      )}
      {error && <Banner status="error" title={error} role="alert" />}

      <Card padding={5} variant="muted">
        <MetaRow items={[
          {label: copy.t('assembly.metaDate'), value: copy.dateTime(assembly.date)},
          {label: copy.t('assembly.metaPlace'), value: assembly.place},
          {label: copy.t('assembly.metaProxy'), value: copy.date(assembly.proxyDeadline)},
          {label: copy.t('assembly.metaProposal'), value: copy.date(assembly.proposalDeadline)},
        ]} />
      </Card>

      <ProxyForm
        assemblyId={assembly.id}
        assemblyTitle={assembly.title}
        assemblyDate={copy.dateTime(assembly.date)}
        place={assembly.place}
        society={assembly.society.name}
        proxyDeadline={assembly.proxyDeadline}
        proxyRules={assembly.proxyRules ?? {}}
        agenda={agenda.map(item => ({
          id: item.id,
          order: item.order,
          title: item.title,
          myChoice: item.myChoice,
        }))}
      />

      <HStack gap={4} wrap="wrap" hAlign="between" vAlign="end" width="100%">
        <VStack gap={1} hAlign="start">
          <Text type="label" color="accent">{copy.t('assembly.impactLabel')}</Text>
          <Text color="secondary">{copy.t('assembly.impactDescription')}</Text>
        </VStack>
        <Selector
          label={copy.t('assembly.perspective')}
          value={perspective}
          onChange={value => {
            if (value === 'performer' || value === 'songwriter' || value === 'producer') setPerspective(value);
          }}
          options={[
            {value: 'performer', label: copy.t('assembly.performer')},
            {value: 'songwriter', label: copy.t('assembly.songwriter')},
            {value: 'producer', label: copy.t('assembly.producer')},
          ]}
        />
      </HStack>

      <VStack gap={4} width="100%">
        {agenda.map(item => {
          const isExpanded = expanded.has(item.id);
          const impact = item.impact[perspective] ?? item.impact.performer ?? item.impact.songwriter ?? item.impact.producer;
          const total = item.counts.total;
          const countLabel = (value: number | null) => value === null ? copy.t('assembly.underThree') : String(value);
          return (
            <Card key={item.id} padding={6}>
              <VStack gap={4} hAlign="start">
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Badge label={copy.t('assembly.point', {order: item.order})} variant="neutral" />
                  <Badge label={copy.t('assembly.summaryVerified')} variant="success" />
                  {item.isPreGenerated && (
                    <Badge label={copy.t('assembly.preGenerated')} variant="neutral" />
                  )}
                </HStack>
                <Text id={item.id} size="lg" weight="semibold">{item.title}</Text>
                <Text as="p">{item.summary}</Text>

                {impact && (
                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="accent">{copy.t('assembly.impactLabel')}</Text>
                    <Text as="p" color="secondary">{impact}</Text>
                  </VStack>
                )}

                {isExpanded && (
                  <Card padding={4} variant="muted">
                    <VStack gap={2} hAlign="start">
                      <Text type="label" color="secondary">{copy.t('assembly.more')}</Text>
                      <Text as="p">{item.summaryLong}</Text>
                    </VStack>
                  </Card>
                )}

                {item.citations.length > 0 && (
                  <Card padding={4} variant="muted">
                    <VStack gap={3} hAlign="start">
                      <HStack gap={2} vAlign="center">
                        <Icon icon="info" size="sm" />
                        <Text type="label" color="secondary">
                          {copy.t(item.citations.length === 1 ? 'assembly.citationOne' : 'assembly.citationMany')}
                        </Text>
                      </HStack>
                      {item.citations.map((citation, index) => (
                        <VStack key={`${item.id}-${index}`} gap={1} hAlign="start">
                          <Text as="p">{copy.t('assembly.quote', {quote: citation.quote})}</Text>
                          {item.sourceUrl && (
                            <Button
                              label={copy.t('assembly.pdfPage', {page: citation.page})}
                              size="sm"
                              href={`${item.sourceUrl}#page=${citation.page}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            />
                          )}
                        </VStack>
                      ))}
                    </VStack>
                  </Card>
                )}

                <HStack gap={2} wrap="wrap">
                  <Button
                    label={copy.t(isExpanded ? 'assembly.showLess' : 'assembly.explainMore')}
                    size="sm"
                    onClick={() => toggleExpanded(item.id)}
                  />
                </HStack>

                <VStack gap={2} hAlign="start" width="100%">
                  {isSignedIn ? (
                    <>
                      <RadioList
                        label={copy.t('assembly.voteQuestion')}
                        value={item.myChoice ?? ''}
                        onChange={value => {
                          if (value === 'for' || value === 'against' || value === 'abstain') {
                            void choose(item.id, value);
                          }
                        }}
                        orientation="horizontal"
                        isDisabled={saving === item.id}>
                        <RadioListItem value="for" label={copy.t('assembly.choiceFor')} />
                        <RadioListItem value="against" label={copy.t('assembly.choiceAgainst')} />
                        <RadioListItem value="abstain" label={copy.t('assembly.choiceAbstain')} />
                      </RadioList>
                      <Text type="label" color="secondary" role="status">
                        {item.myChoice
                          ? copy.t('assembly.choiceSaved', {choice: copy.t(choiceKeys[item.myChoice])})
                          : copy.t('assembly.noChoice')}
                      </Text>
                      {item.myChoice && (
                        <Button
                          label={copy.t('assembly.clearChoice')}
                          size="sm"
                          isDisabled={saving === item.id}
                          onClick={() => void clear(item.id)}
                        />
                      )}
                      <Text type="label" color="secondary" role="status">
                        {total === null
                          ? copy.t('assembly.countsSuppressed')
                          : `${copy.t('assembly.counts', {
                              for: countLabel(item.counts.for),
                              against: countLabel(item.counts.against),
                              abstain: countLabel(item.counts.abstain),
                            })}${assembly.isSample ? copy.t('assembly.countsSample') : ''}`}
                      </Text>
                      <Text type="label" color="secondary">{copy.t('assembly.privateNote')}</Text>
                      <Button label={copy.t('common.privacyNotice')} size="sm" href={memberPaths.privacy} />
                    </>
                  ) : (
                    <HStack gap={2} wrap="wrap" vAlign="center">
                      <Text color="secondary">{copy.t('assembly.signInToSave')}</Text>
                      <Button label={copy.t('common.signIn')} size="sm" href={memberPaths.join} />
                    </HStack>
                  )}
                </VStack>
              </VStack>
            </Card>
          );
        })}
      </VStack>

      <Text color="secondary" type="label">{copy.t('assembly.originalLanguageNote')}</Text>

      <BallotGuide
        title={assembly.title}
        society={assembly.society.name}
        date={copy.dateTime(assembly.date)}
        place={assembly.place}
        isSample={assembly.isSample}
        agenda={agenda.map(({order, title, myChoice}) => ({order, title, choice: myChoice}))}
        onPrint={() => recordEvent('guide_print')}
      />

      {(assembly.status === 'past' || assembly.status === 'today') && (
        <AssemblyFeedback assemblyId={assembly.id} initial={feedback} />
      )}

      <AskDocuments />
    </MemberPage>
  );
}
