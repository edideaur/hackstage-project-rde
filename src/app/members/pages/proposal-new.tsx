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

const statusLabel = {
  draft: 'Ciornă',
  pending_review: 'În verificare',
  open: 'Publicată',
  closed: 'Închisă',
  rejected: 'Respinsă',
} as const;

const statusVariant = {
  draft: 'neutral',
  pending_review: 'warning',
  open: 'success',
  closed: 'neutral',
  rejected: 'error',
} as const;

const fieldLabel: Record<string, string> = {
  title: 'Titlu',
  summary: 'Rezumat',
  rationale: 'Motivare',
  requestedAction: 'Acțiune cerută',
  sources: 'Surse',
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(value));
}

export default function ProposalNewPage() {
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
      if (!response.ok) throw new Error(body.message ?? 'Propunerile tale nu au putut fi încărcate.');
      const mine = body as MineResponse;
      setData(mine);
      setForm(current => current.societyId || mine.societies.length === 0
        ? current
        : {...current, societyId: mine.societies[0].id});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Propunerile tale nu au putut fi încărcate.');
    }
  }, []);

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
      if (!response.ok) throw new Error(body.message ?? 'Acțiunea nu a putut fi făcută.');
      setNotice(success);
      await load();
      return body.proposal as MyProposal;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Acțiunea nu a putut fi făcută.');
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function saveDraft() {
    const payload = {
      ...(editingId ? {id: editingId} : {}),
      societyId: form.societyId,
      title: form.title,
      summary: form.summary,
      rationale: form.rationale,
      requestedAction: form.requestedAction,
      sources: parseSources(form.sources),
      showName: form.showName,
    };
    const saved = await send('/api/member/proposals', editingId ? 'PUT' : 'POST', payload, 'Ciorna este salvată. Nu este publică.');
    if (saved) {
      setEditingId(saved.id);
    }
    return saved;
  }

  async function submitForReview(id: string, fromForm = false) {
    const saved = await send('/api/member/proposals/submit', 'POST', {id},
      'Propunerea a fost trimisă la verificare. Echipa Quorum verifică acuratețea și neutralitatea formulării, nu punctul de vedere.');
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
      <MemberPage eyebrow="Propune" title="Intră în cont ca să propui." backHref={memberPaths.proposals} backLabel="Toate propunerile">
        <EmptyState
          headingLevel={2}
          icon="check"
          title="Ai nevoie de un cont"
          description="Propunerile pot fi create doar de membri cu apartenență verificată."
          actions={<Button label="Intră în cont" variant="primary" href={memberPaths.join} />}
        />
      </MemberPage>
    );
  }

  const canCreate = data?.isProposer === true && data.limits.active < data.limits.maxActive;
  const showForm = data?.isProposer === true && (editingId !== null || canCreate);

  return (
    <MemberPage
      eyebrow="Propune"
      title="Propune o idee pentru adunare."
      description="Scrie faptele și sursele, apoi trimite propunerea la verificare. Echipa Quorum verifică acuratețea și neutralitatea formulării, nu punctul tău de vedere."
      backHref={memberPaths.proposals}
      backLabel="Toate propunerile">
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}

      {data !== null && !data.isProposer && (
        <Banner
          status="info"
          title="Nu ai încă rolul de propunător"
          description="Rolul se acordă membrilor cu apartenență verificată, după o scurtă verificare făcută de echipa Quorum. Poți încărca dovada apartenenței din contul tău și apoi poți cere rolul echipei."
        />
      )}

      {data?.isProposer === true && !showForm && (
        <Banner
          status="warning"
          title={`Ai atins limita de ${data.limits.maxActive} propuneri active`}
          description="Ciornele, propunerile în verificare și cele deschise contează. Poți propune din nou după ce una este închisă sau respinsă."
        />
      )}

      {showForm && data && (
        <Card padding={6}>
          <VStack gap={4} hAlign="start" width="100%" maxWidth={680}>
            <Heading level={2}>{editingId ? 'Modifică propunerea' : 'Propunere nouă'}</Heading>
            <Selector
              label="Societate"
              value={form.societyId}
              onChange={value => setForm({...form, societyId: value ?? ''})}
              options={data.societies.map(society => ({value: society.id, label: society.name}))}
              isRequired
            />
            <TextInput width="100%"
              label="Titlu"
              value={form.title}
              onChange={value => setForm({...form, title: value})}
              description="Scurt și neutru, fără calificative. 8–140 de caractere."
              isRequired
            />
            <TextArea width="100%"
              label="Rezumat"
              value={form.summary}
              onChange={value => setForm({...form, summary: value})}
              description="Opțional, cel mult 300 de caractere. Dacă lași gol, folosim acțiunea cerută."
              rows={2}
              maxLength={300}
            />
            <TextArea width="100%"
              label="Motivare"
              value={form.rationale}
              onChange={value => setForm({...form, rationale: value})}
              description="Fapte care pot fi verificate în surse. Fără acuzații la adresa unor persoane."
              rows={6}
              maxLength={3000}
              isRequired
            />
            <TextArea width="100%"
              label="Ce ceri adunării"
              value={form.requestedAction}
              onChange={value => setForm({...form, requestedAction: value})}
              description="Acțiunea concretă pe care o ceri. Apare și ca rezumat în listă."
              rows={3}
              maxLength={600}
              isRequired
            />
            <TextArea width="100%"
              label="Surse"
              value={form.sources}
              onChange={value => setForm({...form, sources: value})}
              description="Câte un link http sau https pe linie, cel puțin unul. Poți scrie „Etichetă | https://…”. Cel mult 5."
              rows={3}
              isRequired
            />
            <CheckboxInput
              label="Afișează-mi numele public"
              description="Implicit, propunerea apare ca „Membru verificat”."
              value={form.showName}
              onChange={value => setForm({...form, showName: value})}
            />
            <HStack gap={2} wrap="wrap">
              <Button label="Salvează ciorna" isDisabled={isBusy} onClick={() => void saveDraft()} />
              <Button label="Salvează și trimite la verificare" variant="primary" isDisabled={isBusy} onClick={() => void saveAndSubmit()} />
              {editingId && <Button label="Renunță la modificări" variant="secondary" isDisabled={isBusy} onClick={resetForm} />}
            </HStack>
            <Text type="label" color="secondary">
              Propunerile sunt limitate la {data.limits.maxActive} active per membru. Nimic nu este public până nu este aprobat.
            </Text>
          </VStack>
        </Card>
      )}

      {data !== null && data.proposals.length > 0 && (
        <VStack gap={4} width="100%">
          <Heading level={2}>Propunerile mele</Heading>
          {data.proposals.map(proposal => (
            <Card key={proposal.id} padding={5}>
              <VStack gap={3} hAlign="start" width="100%">
                <HStack gap={2} wrap="wrap" vAlign="center">
                  <Badge label={statusLabel[proposal.status]} variant={statusVariant[proposal.status]} />
                  <Badge label={proposal.society.name} variant="neutral" />
                </HStack>
                <Text size="lg" weight="semibold">{proposal.title}</Text>
                <Text as="p" color="secondary">{proposal.summary}</Text>

                {proposal.status === 'rejected' && proposal.rejectionReason && (
                  <Banner status="error" title="Motivul respingerii" description={proposal.rejectionReason} />
                )}
                {proposal.adminEdits.length > 0 && (
                  <VStack gap={2} hAlign="start" width="100%">
                    <Text type="label" color="accent">Modificări făcute de echipa Quorum</Text>
                    {proposal.adminEdits.map(edit => (
                      <Card key={edit.id} padding={4} variant="muted">
                        <VStack gap={1} hAlign="start">
                          <Text type="label" color="secondary">{formatDate(edit.at)}{edit.note ? ` · ${edit.note}` : ''}</Text>
                          {Object.keys(edit.after).map(key => (
                            <VStack key={key} gap={0.5} hAlign="start">
                              <Text weight="medium">{fieldLabel[key] ?? key}</Text>
                              <Text type="supporting" color="secondary">Înainte: {formatValue(edit.before[key])}</Text>
                              <Text type="supporting">Acum: {formatValue(edit.after[key])}</Text>
                            </VStack>
                          ))}
                        </VStack>
                      </Card>
                    ))}
                  </VStack>
                )}

                <HStack gap={2} wrap="wrap">
                  {(proposal.status === 'draft' || proposal.status === 'rejected') && (
                    <Button label="Modifică" isDisabled={isBusy} onClick={() => startEdit(proposal)} />
                  )}
                  {(proposal.status === 'draft' || proposal.status === 'rejected') && (
                    <Button
                      label={proposal.status === 'rejected' ? 'Retrimite la verificare' : 'Trimite la verificare'}
                      variant="primary"
                      isDisabled={isBusy}
                      onClick={() => void submitForReview(proposal.id)}
                    />
                  )}
                  {(proposal.status === 'open' || proposal.status === 'closed') && (
                    <Button label="Vezi pagina publică" href={proposalPath(proposal.id)} />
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
