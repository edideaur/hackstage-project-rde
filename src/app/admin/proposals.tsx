import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useCallback, useEffect, useState} from 'react';

type Source = {label: string; url: string};
type Status = 'draft' | 'pending_review' | 'open' | 'closed' | 'rejected';
type NeutralityFlag = {field: string; text: string; reason: string; source: 'phrase_list' | 'model'};

type Edit = {
  id: string;
  by: string;
  role: string;
  note: string | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  at: string;
};

type AdminProposal = {
  id: string;
  society: {id: string; name: string};
  title: string;
  summary: string;
  rationale: string;
  requestedAction: string;
  sources: Source[];
  neutrality: NeutralityFlag[];
  status: Status;
  rejectionReason: string | null;
  proposer: {id: string; name: string | null; showsName: boolean} | null;
  openReports: number;
  submittedAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  edits: Edit[];
};

type Proposer = {
  id: string;
  name: string | null;
  verifiedSocieties: string;
  isProposer: boolean;
  grantedBy: string | null;
  grantedAt: string | null;
};

type Report = {
  id: string;
  proposal: {id: string; title: string; status: Status};
  reason: string;
  reporter: {id: string; name: string | null};
  createdAt: string;
  resolvedAt: string | null;
};

type Draft = {
  title: string;
  summary: string;
  rationale: string;
  requestedAction: string;
  sources: string;
  note: string;
};

const statusLabel: Record<Status, string> = {
  draft: 'Ciornă',
  pending_review: 'În verificare',
  open: 'Publicată',
  closed: 'Închisă',
  rejected: 'Respinsă',
};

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

function formatDateTime(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}

function formatValue(value: unknown) {
  if (Array.isArray(value)) return value.map(item => (item as Source).url).join(', ');
  return String(value ?? '');
}

function toDraft(proposal: AdminProposal): Draft {
  return {
    title: proposal.title,
    summary: proposal.summary,
    rationale: proposal.rationale,
    requestedAction: proposal.requestedAction,
    sources: proposal.sources.map(source => `${source.label} | ${source.url}`).join('\n'),
    note: '',
  };
}

function parseSources(text: string) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [first, ...rest] = line.split('|');
    return rest.length > 0 ? {label: first.trim(), url: rest.join('|').trim()} : {label: '', url: line};
  });
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: init?.body ? {'Content-Type': 'application/json'} : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? 'Acțiunea nu a putut fi făcută.');
  return data as T;
}

export default function AdminProposals() {
  const [section, setSection] = useState('queue');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Moderarea propunerilor.</Heading>
        <Text as="p" color="secondary">
          Verificăm acuratețea și neutralitatea formulării, nu punctul de vedere. Orice modificare de text este
          vizibilă propunătorului, iar fiecare acțiune intră în audit log.
        </Text>
      </VStack>

      <SegmentedControl value={section} onChange={value => { setSection(value); setError(''); setNotice(''); }} label="Secțiune">
        <SegmentedControlItem value="queue" label="Propuneri" />
        <SegmentedControlItem value="proposers" label="Propunători" />
        <SegmentedControlItem value="reports" label="Raportări" />
      </SegmentedControl>

      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}

      {section === 'queue' && <Queue onError={setError} onNotice={setNotice} />}
      {section === 'proposers' && <Proposers onError={setError} onNotice={setNotice} />}
      {section === 'reports' && <Reports onError={setError} onNotice={setNotice} />}
    </>
  );
}

type SectionProps = {onError: (message: string) => void; onNotice: (message: string) => void};

function Queue({onError, onNotice}: SectionProps) {
  const [status, setStatus] = useState('pending_review');
  const [items, setItems] = useState<AdminProposal[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reason, setReason] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{proposals: AdminProposal[]; counts: Record<string, number>}>(
        `/api/admin/proposals?status=${status}`,
      );
      setItems(data.proposals);
      setCounts(data.counts);
      setSelectedId(current => data.proposals.some(item => item.id === current) ? current : data.proposals[0]?.id ?? null);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Propunerile nu au putut fi încărcate.');
    }
  }, [status, onError]);

  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  const selected = items?.find(item => item.id === selectedId) ?? null;

  useEffect(() => {
    setDraft(selected ? toDraft(selected) : null);
    setReason('');
  }, [selected?.id, selected?.title, selected?.summary, selected?.rationale, selected?.requestedAction,
    selected?.status, selected?.edits.length]);

  async function run(action: 'edit' | 'approve' | 'reject') {
    if (!selected || !draft) return;
    setIsBusy(true);
    onError('');
    onNotice('');
    try {
      const payload = action === 'edit'
        ? {
            id: selected.id, action,
            title: draft.title, summary: draft.summary, rationale: draft.rationale,
            requestedAction: draft.requestedAction, sources: parseSources(draft.sources), note: draft.note,
          }
        : action === 'reject'
          ? {id: selected.id, action, reason}
          : {id: selected.id, action};
      await api('/api/admin/proposals', {method: 'POST', body: JSON.stringify(payload)});
      onNotice(action === 'edit'
        ? 'Modificarea este salvată și vizibilă propunătorului.'
        : action === 'approve' ? 'Propunerea este publicată.' : 'Propunerea este respinsă; propunătorul vede motivul.');
      await load();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Acțiunea nu a putut fi făcută.');
    } finally {
      setIsBusy(false);
    }
  }

  const baseline = selected ? toDraft(selected) : null;
  const isDirty = !!draft && !!baseline && JSON.stringify({...draft, note: ''}) !== JSON.stringify(baseline);
  const canEdit = selected?.status === 'pending_review' || selected?.status === 'open';

  return (
    <>
      <Selector
        label="Stare"
        value={status}
        onChange={value => setStatus(value ?? 'pending_review')}
        options={[
          {value: 'pending_review', label: `În verificare (${counts.pending_review ?? 0})`},
          {value: 'open', label: `Publicate (${counts.open ?? 0})`},
          {value: 'rejected', label: `Respinse (${counts.rejected ?? 0})`},
          {value: 'closed', label: `Închise (${counts.closed ?? 0})`},
          {value: 'all', label: 'Toate'},
        ]}
        width={280}
      />

      {items === null && <Spinner label="Se încarcă propunerile…" />}
      {items !== null && items.length === 0 && (
        <EmptyState headingLevel={2} icon="check" title="Nicio propunere" description="Nu există propuneri în această stare." />
      )}

      {items !== null && items.length > 0 && (
        <Grid columns={{minWidth: 320, max: 2, repeat: 'fit'}} gap={4} width="100%">
          <List hasDividers aria-label="Propuneri">
            {items.map(item => (
              <ListItem
                key={item.id}
                label={<Text weight="medium">{item.title}</Text>}
                description={<Text type="supporting" color="secondary">
                  {item.society.name} · {item.proposer?.name ?? 'fără autor'}{item.openReports > 0 ? ` · ${item.openReports} raportări` : ''}
                </Text>}
                endContent={<Badge label={statusLabel[item.status]} variant={statusVariant[item.status]} />}
                isSelected={item.id === selectedId}
                onClick={() => { setSelectedId(item.id); onNotice(''); onError(''); }}
              />
            ))}
          </List>

          {selected && draft && (
            <Card padding={5}>
              <VStack gap={4} hAlign="start" width="100%">
                <HStack gap={2} wrap="wrap" vAlign="center">
                  <Badge label={statusLabel[selected.status]} variant={statusVariant[selected.status]} />
                  <Badge label={selected.society.name} variant="neutral" />
                  {selected.openReports > 0 && <Badge label={`${selected.openReports} raportări`} variant="warning" />}
                </HStack>
                <Text type="label" color="secondary">
                  Propusă de {selected.proposer?.name ?? '—'}
                  {selected.proposer ? (selected.proposer.showsName ? ' (nume public)' : ' (apare ca „Membru verificat”)') : ''}
                  {' · trimisă '}{formatDateTime(selected.submittedAt)}
                </Text>
                {selected.reviewedBy && (
                  <Text type="label" color="secondary">Ultima verificare: {selected.reviewedBy} · {formatDateTime(selected.reviewedAt)}</Text>
                )}
                {selected.rejectionReason && (
                  <Banner status="error" title="Motivul respingerii" description={selected.rejectionReason} />
                )}
                {selected.neutrality.length > 0 && (
                  <Banner
                    status="warning"
                    title="Limbaj de recomandare sau de judecată"
                    description={`Verifică formularea înainte de publicare. Semnalări: ${selected.neutrality.map(flag => `„${flag.text}” (${flag.reason})`).join('; ')}.`}
                  />
                )}

                <TextInput width="100%" label="Titlu" value={draft.title} isDisabled={!canEdit}
                  onChange={value => setDraft({...draft, title: value})} />
                <TextArea width="100%" label="Rezumat" value={draft.summary} rows={2} maxLength={300} isDisabled={!canEdit}
                  onChange={value => setDraft({...draft, summary: value})} />
                <TextArea width="100%" label="Motivare" value={draft.rationale} rows={6} maxLength={3000} isDisabled={!canEdit}
                  onChange={value => setDraft({...draft, rationale: value})} />
                <TextArea width="100%" label="Acțiunea cerută" value={draft.requestedAction} rows={3} maxLength={600} isDisabled={!canEdit}
                  onChange={value => setDraft({...draft, requestedAction: value})} />
                <TextArea width="100%" label="Surse (un link http sau https pe linie)" value={draft.sources} rows={3} isDisabled={!canEdit}
                  onChange={value => setDraft({...draft, sources: value})} />

                {canEdit && (
                  <>
                    <TextInput width="100%"
                      label="Motivul modificării"
                      description="Obligatoriu la modificare. Propunătorul îl vede alături de textul înainte și după."
                      value={draft.note}
                      onChange={value => setDraft({...draft, note: value})}
                    />
                    <Button label="Salvează modificarea" isDisabled={isBusy || !isDirty} onClick={() => void run('edit')} />
                  </>
                )}

                {selected.status === 'pending_review' && (
                  <Button
                    label="Aprobă și publică"
                    variant="primary"
                    isDisabled={isBusy || isDirty}
                    onClick={() => void run('approve')}
                  />
                )}
                {isDirty && selected.status === 'pending_review' && (
                  <Text type="label" color="secondary">Salvează modificările înainte să aprobi.</Text>
                )}

                {canEdit && (
                  <VStack gap={2} hAlign="start" width="100%">
                    <TextArea width="100%"
                      label="Motivul respingerii"
                      description="Obligatoriu. Propunătorul îl vede și poate reformula propunerea."
                      value={reason}
                      onChange={setReason}
                      rows={2}
                      maxLength={1000}
                    />
                    <Button label="Respinge" isDisabled={isBusy || reason.trim().length < 10} onClick={() => void run('reject')} />
                  </VStack>
                )}

                {selected.edits.length > 0 && (
                  <VStack gap={2} hAlign="start" width="100%">
                    <Text type="label" color="accent">Istoric de modificări</Text>
                    {selected.edits.map(edit => (
                      <Card key={edit.id} padding={4} variant="muted">
                        <VStack gap={1} hAlign="start">
                          <Text type="label" color="secondary">
                            {edit.by} · {formatDateTime(edit.at)}{edit.note ? ` · ${edit.note}` : ''}
                          </Text>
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
              </VStack>
            </Card>
          )}
        </Grid>
      )}
    </>
  );
}

function Proposers({onError, onNotice}: SectionProps) {
  const [members, setMembers] = useState<Proposer[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{members: Proposer[]}>('/api/admin/proposers');
      setMembers(data.members);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Membrii nu au putut fi încărcați.');
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(member: Proposer, action: 'grant' | 'revoke') {
    setBusyId(member.id);
    onError('');
    onNotice('');
    try {
      await api('/api/admin/proposers', {method: 'POST', body: JSON.stringify({memberId: member.id, action})});
      onNotice(action === 'grant' ? 'Rolul de propunător a fost acordat.' : 'Rolul de propunător a fost retras.');
      await load();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Acțiunea nu a putut fi făcută.');
    } finally {
      setBusyId(null);
    }
  }

  if (members === null) return <Spinner label="Se încarcă membrii…" />;
  if (members.length === 0) {
    return (
      <EmptyState
        headingLevel={2}
        icon="check"
        title="Niciun membru verificat"
        description="Rolul de propunător se acordă doar membrilor cu apartenență verificată."
      />
    );
  }

  return (
    <VStack gap={3} width="100%" hAlign="start">
      <Text as="p" color="secondary">
        Acordă rolul după o scurtă verificare a apartenenței. Retragerea nu șterge propunerile existente.
      </Text>
      <List hasDividers aria-label="Membri verificați">
        {members.map(member => (
          <ListItem
            key={member.id}
            label={<Text weight="medium">{member.name ?? 'Fără nume'}</Text>}
            description={<Text type="supporting" color="secondary">
              {member.verifiedSocieties || 'fără apartenență verificată'}
              {member.isProposer ? ` · acordat de ${member.grantedBy} · ${formatDateTime(member.grantedAt)}` : ''}
            </Text>}
            endContent={
              <HStack gap={2} vAlign="center">
                {member.isProposer && <Badge label="Propunător" variant="success" />}
                {member.isProposer ? (
                  <Button label="Retrage rolul" size="sm" variant="secondary" isDisabled={busyId === member.id}
                    onClick={() => void change(member, 'revoke')} />
                ) : (
                  <Button label="Acordă rolul" size="sm" isDisabled={busyId === member.id}
                    onClick={() => void change(member, 'grant')} />
                )}
              </HStack>
            }
          />
        ))}
      </List>
    </VStack>
  );
}

function Reports({onError, onNotice}: SectionProps) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{reports: Report[]}>('/api/admin/proposal-reports');
      setReports(data.reports);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Raportările nu au putut fi încărcate.');
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(report: Report) {
    setBusyId(report.id);
    onError('');
    onNotice('');
    try {
      await api('/api/admin/proposal-reports', {method: 'POST', body: JSON.stringify({id: report.id, action: 'resolve'})});
      onNotice('Raportarea este închisă.');
      await load();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Acțiunea nu a putut fi făcută.');
    } finally {
      setBusyId(null);
    }
  }

  if (reports === null) return <Spinner label="Se încarcă raportările…" />;
  if (reports.length === 0) {
    return <EmptyState headingLevel={2} icon="check" title="Nicio raportare deschisă" description="Raportările membrilor apar aici." />;
  }

  return (
    <List hasDividers aria-label="Raportări deschise">
      {reports.map(report => (
        <ListItem
          key={report.id}
          label={<Text weight="medium">{report.proposal.title}</Text>}
          description={<Text type="supporting" color="secondary">
            {report.reason} · {report.reporter.name ?? 'membru'} · {formatDateTime(report.createdAt)} · {statusLabel[report.proposal.status]}
          </Text>}
          endContent={
            <Button label="Închide raportarea" size="sm" isDisabled={busyId === report.id} onClick={() => void resolve(report)} />
          }
        />
      ))}
    </List>
  );
}
