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
import {AskDocuments} from '../ask-documents';
import {AssemblyFeedback, type MyFeedback} from '../assembly-feedback';
import {BallotGuide} from '../ballot-guide';
import {assemblyPath, memberPaths} from '../navigation';
import {ProxyForm} from '../proxy-form';
import {useMemberSession} from '../session';
import {ShareMenu} from '../share';
import {MemberPage, MetaRow} from '../ui';

type Perspective = 'performer' | 'songwriter' | 'producer';

const choiceLabels = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
} as const;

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

function formatDateTime(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function AssemblyDetailPage({id}: {id: string}) {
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
        if (!response.ok) throw new Error(data.message ?? 'Adunarea nu a putut fi încărcată.');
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
        if (active) setError(cause instanceof Error ? cause.message : 'Adunarea nu a putut fi încărcată.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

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
      if (!response.ok) throw new Error(data.message ?? 'Intenția nu a putut fi salvată.');
      setAgenda(current => current.map(item => item.id === itemId
        ? {...item, myChoice: data.myChoice, counts: data.counts}
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Intenția nu a putut fi salvată.');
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
      if (!response.ok) throw new Error(data.message ?? 'Intenția nu a putut fi ștearsă.');
      setAgenda(current => current.map(item => item.id === itemId
        ? {...item, myChoice: null, counts: data.counts}
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Intenția nu a putut fi ștearsă.');
    } finally {
      setSaving(null);
    }
  }

  if (isLoading) {
    return (
      <MemberPage eyebrow="Adunare generală" title="Se încarcă agenda…" description="">
        <Text color="secondary" role="status">Se încarcă punctele și citatele din documentul public…</Text>
      </MemberPage>
    );
  }

  if (!assembly) {
    return (
      <MemberPage eyebrow="Adunare generală" title="Adunarea nu a fost găsită" backHref={assembliesPath} backLabel="Toate adunările">
        <EmptyState
          headingLevel={2}
          icon="calendar"
          title="Pagina nu există"
          description={error || 'Linkul poate fi vechi sau greșit.'}
          actions={<Button label="Vezi adunările" href={assembliesPath} />}
        />
      </MemberPage>
    );
  }

  return (
    <MemberPage
      eyebrow={`${assembly.society.name} · Adunare generală`}
      title={assembly.title}
      description="Fiecare punct are un rezumat, ce înseamnă pentru tine și citatul din documentul public. Verifică sursa înainte să decizi."
      backHref={assembliesPath}
      backLabel="Toate adunările"
      actions={
        <ShareMenu
          kind="assembly"
          title={assembly.title}
          society={assembly.society.name}
          path={assemblyPath(assembly.id)}
        />
      }>
      {assembly.isSample && (
        <Banner
          status="warning"
          title="Agendă demonstrativă"
          description="Punctele sunt extrase din documente publice, dar nu reprezintă încă o convocare oficială. Data adunării este de confirmat."
        />
      )}
      {demo?.mode && (
        <Banner
          status="info"
          title={demo.label}
          description="Rezumatele și răspunsurile acestei demonstrații sunt pre-generate din documentul public și funcționează fără internet. Verifică întotdeauna sursa."
        />
      )}
      {error && <Banner status="error" title={error} role="alert" />}

      <Card padding={5} variant="muted">
        <MetaRow items={[
          {label: 'Data', value: formatDateTime(assembly.date)},
          {label: 'Loc', value: assembly.place},
          {label: 'Termen procuri', value: formatDate(assembly.proxyDeadline)},
          {label: 'Termen propuneri', value: formatDate(assembly.proposalDeadline)},
        ]} />
      </Card>

      <ProxyForm
        assemblyId={assembly.id}
        assemblyTitle={assembly.title}
        assemblyDate={formatDate(assembly.date)}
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
          <Text type="label" color="accent">Ce înseamnă pentru tine</Text>
          <Text color="secondary">Alege perspectiva ca să vezi impactul relevant.</Text>
        </VStack>
        <Selector
          label="Perspectiva"
          value={perspective}
          onChange={value => {
            if (value === 'performer' || value === 'songwriter' || value === 'producer') setPerspective(value);
          }}
          options={[
            {value: 'performer', label: 'Artist interpret'},
            {value: 'songwriter', label: 'Autor / compozitor'},
            {value: 'producer', label: 'Producător'},
          ]}
        />
      </HStack>

      <VStack gap={4} width="100%">
        {agenda.map(item => {
          const isExpanded = expanded.has(item.id);
          const impact = item.impact[perspective] ?? item.impact.performer ?? item.impact.songwriter ?? item.impact.producer;
          const total = item.counts.total;
          const countLabel = (value: number | null) => value === null ? 'sub 3' : String(value);
          return (
            <Card key={item.id} padding={6}>
              <VStack gap={4} hAlign="start">
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Badge label={`Punctul ${item.order}`} variant="neutral" />
                  <Badge label="Rezumat verificat" variant="success" />
                  {item.isPreGenerated && (
                    <Badge label={demo?.preGeneratedLabel ?? 'Pre-generat pentru demo'} variant="neutral" />
                  )}
                </HStack>
                <Text size="lg" weight="semibold">{item.title}</Text>
                <Text as="p">{item.summary}</Text>

                {impact && (
                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="accent">Ce înseamnă pentru tine</Text>
                    <Text as="p" color="secondary">{impact}</Text>
                  </VStack>
                )}

                {isExpanded && (
                  <Card padding={4} variant="muted">
                    <VStack gap={2} hAlign="start">
                      <Text type="label" color="secondary">Mai pe larg</Text>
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
                          {item.citations.length === 1 ? 'Citat din document' : 'Citate din document'}
                        </Text>
                      </HStack>
                      {item.citations.map((citation, index) => (
                        <VStack key={`${item.id}-${index}`} gap={1} hAlign="start">
                          <Text as="p">„{citation.quote}”</Text>
                          {item.sourceUrl && (
                            <Button
                              label={`Vezi pagina ${citation.page} în PDF`}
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
                    label={isExpanded ? 'Arată mai puțin' : 'Explică mai mult'}
                    size="sm"
                    onClick={() => toggleExpanded(item.id)}
                  />
                </HStack>

                <VStack gap={2} hAlign="start" width="100%">
                  {isSignedIn ? (
                    <>
                      <RadioList
                        label="Cum intenționezi să votezi?"
                        value={item.myChoice ?? ''}
                        onChange={value => {
                          if (value === 'for' || value === 'against' || value === 'abstain') {
                            void choose(item.id, value);
                          }
                        }}
                        orientation="horizontal"
                        isDisabled={saving === item.id}>
                        <RadioListItem value="for" label="Pentru" />
                        <RadioListItem value="against" label="Împotrivă" />
                        <RadioListItem value="abstain" label="Abținere" />
                      </RadioList>
                      <Text type="label" color="secondary" role="status">
                        {item.myChoice
                          ? `Alegerea ta: ${choiceLabels[item.myChoice]}. O poți schimba sau șterge oricând.`
                          : 'Nu ai notat încă o alegere. Intenția rămâne privată.'}
                      </Text>
                      {item.myChoice && (
                        <Button
                          label="Șterge intenția"
                          size="sm"
                          isDisabled={saving === item.id}
                          onClick={() => void clear(item.id)}
                        />
                      )}
                      <Text type="label" color="secondary" role="status">
                        {total === null
                          ? 'Numărătoare anonimă: valorile sub 3 sunt ascunse, ca nicio persoană să nu poată fi recunoscută dintr-un total. Intenția ta rămâne privată.'
                          : `Numărătoare anonimă: ${countLabel(item.counts.for)} pentru · ${countLabel(item.counts.against)} împotrivă · ${countLabel(item.counts.abstain)} abținere. Valorile sub 3 sunt ascunse.${assembly.isSample ? ' Cifrele sunt demonstrative.' : ''}`}
                      </Text>
                      <Text type="label" color="secondary">
                        Aceasta este o intenție privată, nu un vot oficial. Votul se exprimă prin procedura societății. Doar numerele agregate sunt vizibile.
                      </Text>
                      <Button label="Nota de confidențialitate" size="sm" href={memberPaths.privacy} />
                    </>
                  ) : (
                    <HStack gap={2} wrap="wrap" vAlign="center">
                      <Text color="secondary">Intră în cont ca să îți salvezi intenția.</Text>
                      <Button label="Intră în cont" size="sm" href={memberPaths.join} />
                    </HStack>
                  )}
                </VStack>
              </VStack>
            </Card>
          );
        })}
      </VStack>

      <BallotGuide
        title={assembly.title}
        society={assembly.society.name}
        date={formatDateTime(assembly.date)}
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
