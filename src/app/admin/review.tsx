import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useCallback, useEffect, useState} from 'react';

type ReviewCitation = {
  page: number;
  quote: string;
  section: string | null;
  isVerified: boolean;
  reason: string | null;
  reasonText: string;
  foundOnPage: number | null;
  excerpt: string | null;
};

type ReviewItem = {
  id: string;
  assembly: {id: string; title: string; society: string};
  order: number;
  title: string;
  status: 'draft' | 'needs_review' | 'approved';
  summaryShort: string;
  summaryLong: string;
  impact: {performer: string | null; songwriter: string | null; producer: string | null};
  citations: ReviewCitation[];
  allCitationsVerified: boolean;
  neutralityFlags: Array<{field: string; text: string; reason: string; source: 'phrase_list' | 'model'}>;
  reviewedBy: string | null;
  reviewedAt: string | null;
};

type Draft = {
  summaryShort: string;
  summaryLong: string;
  impactPerformer: string;
  impactSongwriter: string;
  impactProducer: string;
};

const statusLabel = {
  draft: 'Ciornă',
  needs_review: 'De verificat',
  approved: 'Aprobat',
} as const;

const statusVariant = {
  draft: 'neutral',
  needs_review: 'warning',
  approved: 'success',
} as const;

function toDraft(item: ReviewItem): Draft {
  return {
    summaryShort: item.summaryShort,
    summaryLong: item.summaryLong,
    impactPerformer: item.impact.performer ?? '',
    impactSongwriter: item.impact.songwriter ?? '',
    impactProducer: item.impact.producer ?? '',
  };
}

function formatDateTime(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export default function AdminReview() {
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [demo, setDemo] = useState<{mode: boolean; label: string}>({mode: false, label: ''});

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/review', {credentials: 'same-origin', cache: 'no-store'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Rezumatele nu au putut fi încărcate.');
      const list = data.items as ReviewItem[];
      setItems(list);
      setSelectedId(current => current ?? list[0]?.id ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Rezumatele nu au putut fi încărcate.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetch('/api/health', {cache: 'no-store'})
      .then(response => response.json())
      .then((data: {demo?: {mode?: boolean; label?: string}}) => {
        if (data.demo?.mode) setDemo({mode: true, label: data.demo.label ?? 'Mod demo: conținut pre-generat'});
      })
      .catch(() => {
        // The review screen still works; only the demo badge is missing.
      });
  }, []);

  const selected = items?.find(item => item.id === selectedId) ?? null;

  useEffect(() => {
    setDraft(selected ? toDraft(selected) : null);
    // Reset the draft only when the selected item changes or is replaced by a save.
  }, [selected?.id, selected?.summaryShort, selected?.summaryLong, selected?.impact.performer,
    selected?.impact.songwriter, selected?.impact.producer]);

  async function run(action: 'edit' | 'approve' | 'unpublish') {
    if (!selected) return;
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/review', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(action === 'edit' && draft
          ? {id: selected.id, action, ...draft}
          : {id: selected.id, action}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Acțiunea nu a putut fi făcută.');
      const updated = data.item as ReviewItem;
      setItems(current => current?.map(item => item.id === updated.id ? updated : item) ?? current);
      setNotice(
        action === 'edit'
          ? updated.status === 'approved'
            ? 'Modificarea este salvată și vizibilă public acum.'
            : 'Modificarea este salvată. Rezumatul rămâne nepublicat.'
          : action === 'approve'
            ? 'Rezumatul este aprobat și publicat.'
            : 'Rezumatul nu mai este public.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Acțiunea nu a putut fi făcută.');
      void load();
    } finally {
      setIsBusy(false);
    }
  }

  async function generate() {
    if (!selected) return;
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/summaries/generate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: selected.id}),
      });
      const data = await response.json();
      if (data.status === 'fallback') {
        setNotice(data.reason);
      } else if (data.status === 'demo_mode') {
        setNotice(data.reason ?? 'Mod demo: generarea AI este dezactivată.');
      } else if (data.status === 'cached') {
        setNotice(data.reason ?? 'Mod demo: se folosește rezumatul pre-generat.');
      } else if (data.status === 'skipped_approved') {
        setNotice('Rezumatul este aprobat, deci nu a fost schimbat.');
      } else if (!response.ok) {
        throw new Error(data.reason ?? data.message ?? 'Ciorna nu a putut fi generată.');
      } else {
        setNotice('Ciorna AI este salvată ca „De verificat”. Verifică-o și aprob-o ca să fie publică.');
        await load();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ciorna nu a putut fi generată.');
    } finally {
      setIsBusy(false);
    }
  }

  const isDirty = !!selected && !!draft && JSON.stringify(draft) !== JSON.stringify(toDraft(selected));

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Revizuirea rezumatelor.</Heading>
        <Text as="p" color="secondary">
          Doar rezumatele aprobate sunt publice. Aprobarea cere ca fiecare citat să apară cuvânt cu cuvânt în
          document. Fiecare acțiune intră în audit log.
        </Text>
      </VStack>

      {demo.mode && (
        <Banner
          status="info"
          title={demo.label}
          description="Generarea și reîmprospătarea cu AI sunt dezactivate. Rezumatele vin din cache-ul pre-generat din data/demo, iar editările rămân locale."
        />
      )}

      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}
      {items === null && !error && <Spinner label="Se încarcă rezumatele…" />}

      {items !== null && items.length === 0 && (
        <EmptyState headingLevel={2} icon="checkDouble" title="Niciun punct de agendă" description="Nu există încă rezumate de revizuit." />
      )}

      {items !== null && items.length > 0 && (
        <Grid columns={{minWidth: 320, max: 2, repeat: 'fit'}} gap={4} width="100%">
          <List hasDividers aria-label="Puncte de agendă">
            {items.map(item => (
              <ListItem
                key={item.id}
                label={<Text weight="medium">{item.order}. {item.title}</Text>}
                description={<Text type="supporting" color="secondary">{item.assembly.society} · {item.assembly.title}</Text>}
                endContent={<Badge label={statusLabel[item.status]} variant={statusVariant[item.status]} />}
                isSelected={item.id === selectedId}
                onClick={() => {
                  setSelectedId(item.id);
                  setNotice('');
                  setError('');
                }}
              />
            ))}
          </List>

          {selected && draft && (
            <Card padding={5}>
              <VStack gap={4} hAlign="start" width="100%">
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Badge label={statusLabel[selected.status]} variant={statusVariant[selected.status]} />
                  <Badge
                    label={selected.allCitationsVerified ? 'Citate verificate' : 'Verificare eșuată'}
                    variant={selected.allCitationsVerified ? 'success' : 'error'}
                  />
                  <Badge
                    label={selected.neutralityFlags.length === 0 ? 'Neutralitate verificată' : 'Limbaj tendențios'}
                    variant={selected.neutralityFlags.length === 0 ? 'success' : 'error'}
                  />
                </HStack>
                <Heading level={2}>{selected.title}</Heading>
                {selected.neutralityFlags.length > 0 && (
                  <Banner
                    status="warning"
                    title="Formulări de recomandare sau judecată"
                    description={selected.neutralityFlags
                      .map(flag => `${flag.field}: „${flag.text}” (${flag.reason})`)
                      .join(' · ') + '. Reformulează descriptiv ca să poți aproba.'}
                  />
                )}
                {selected.status === 'approved' && (
                  <Text type="label" color="secondary">
                    Aprobat de {selected.reviewedBy} · {formatDateTime(selected.reviewedAt)}
                  </Text>
                )}

                <TextArea label="Rezumat scurt" value={draft.summaryShort} rows={3} maxLength={600}
                  onChange={value => setDraft({...draft, summaryShort: value})} />
                <TextArea label="Rezumat lung („Explică mai mult”)" value={draft.summaryLong} rows={5} maxLength={4000}
                  onChange={value => setDraft({...draft, summaryLong: value})} />
                <TextArea label="Ce înseamnă pentru interpret" value={draft.impactPerformer} rows={3} maxLength={1500}
                  onChange={value => setDraft({...draft, impactPerformer: value})} />
                <TextArea label="Ce înseamnă pentru autor / compozitor" value={draft.impactSongwriter} rows={3} maxLength={1500}
                  onChange={value => setDraft({...draft, impactSongwriter: value})} />
                <TextArea label="Ce înseamnă pentru producător" value={draft.impactProducer} rows={3} maxLength={1500}
                  onChange={value => setDraft({...draft, impactProducer: value})} />

                <VStack gap={3} hAlign="start" width="100%">
                  <Text type="label" color="accent">Citate și sursa lor</Text>
                  {selected.citations.length === 0 && (
                    <Banner status="warning" title="Fără citate" description="Un rezumat fără citate nu poate fi aprobat." />
                  )}
                  {selected.citations.map((citation, index) => (
                    <Card key={`${selected.id}-${index}`} padding={4} variant="muted">
                      <VStack gap={2} hAlign="start">
                        <HStack gap={2} vAlign="center" wrap="wrap">
                          <Badge
                            label={citation.isVerified ? 'Verificat cuvânt cu cuvânt' : 'Verificare eșuată'}
                            variant={citation.isVerified ? 'success' : 'error'}
                          />
                          <Text type="label" color="secondary">pagina {citation.page}</Text>
                        </HStack>
                        <Text as="p">„{citation.quote}”</Text>
                        <Text type="label" color="secondary">{citation.reasonText}</Text>
                        <Text type="label" color="secondary">Din document, pagina {citation.page}:</Text>
                        <Text as="p" color="secondary">
                          {citation.excerpt ?? 'Pagina nu a fost găsită în documentul indexat.'}
                        </Text>
                      </VStack>
                    </Card>
                  ))}
                </VStack>

                <HStack gap={2} wrap="wrap">
                  <Button label="Salvează modificările" isDisabled={isBusy || !isDirty} onClick={() => void run('edit')} />
                  {selected.status !== 'approved' && (
                    <Button
                      label="Generează ciornă cu AI"
                      isDisabled={isBusy || demo.mode}
                      onClick={() => void generate()}
                    />
                  )}
                  {selected.status === 'approved' ? (
                    <Button label="Retrage din public" isDisabled={isBusy} onClick={() => void run('unpublish')} />
                  ) : (
                    <Button
                      label="Aprobă și publică"
                      variant="primary"
                      isDisabled={isBusy || isDirty || !selected.allCitationsVerified || selected.neutralityFlags.length > 0}
                      onClick={() => void run('approve')}
                    />
                  )}
                </HStack>
                {isDirty && <Text type="label" color="secondary">Salvează modificările înainte să aprobi.</Text>}
                {demo.mode && (
                  <Text type="label" color="secondary">
                    Mod demo: generarea cu AI este dezactivată, deci ciorna nu poate fi reîmprospătată din model.
                  </Text>
                )}
                {!selected.allCitationsVerified && selected.status !== 'approved' && (
                  <Text type="label" color="secondary">Aprobarea este blocată până când toate citatele sunt verificate.</Text>
                )}
              </VStack>
            </Card>
          )}
        </Grid>
      )}
    </>
  );
}
