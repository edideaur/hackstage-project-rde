import {AspectRatio} from '@astryxdesign/core/AspectRatio';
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

// Verification queue for membership proofs (EDI-48). The proof is shown next to the member
// number and society so the reviewer compares them without leaving the page. The file is
// served only to an admin session and is never cached.

type Proof = {
  id: string;
  memberName: string | null;
  societyName: string;
  memberNumber: string | null;
  mime: string;
  size: number;
  uploadedAt: string;
  fileUrl: string;
  // Reserved for an optional AI pre-check. It only suggests; the decision stays human.
  suggestion: {verdict: string; note: string} | null;
};

const minReason = 10;

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminMemberships() {
  const [proofs, setProofs] = useState<Proof[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/membership-proofs', {credentials: 'same-origin', cache: 'no-store'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Coada nu a putut fi încărcată.');
      const list = data.proofs as Proof[];
      setProofs(list);
      setSelectedId(current => (current && list.some(item => item.id === current) ? current : list[0]?.id ?? null));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Coada nu a putut fi încărcată.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = proofs?.find(item => item.id === selectedId) ?? null;

  useEffect(() => {
    setReason('');
  }, [selected?.id]);

  async function decide(decision: 'approve' | 'reject') {
    if (!selected) return;
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/membership-proof/decision', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: selected.id, decision, reason}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Decizia nu a putut fi salvată.');
      setNotice(decision === 'approve'
        ? 'Apartenența este verificată. Membrul vede acum insigna „Verificat”.'
        : 'Dovada este respinsă. Membrul vede motivul și poate încărca alt fișier.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Decizia nu a putut fi salvată.');
      void load();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Verificarea apartenenței.</Heading>
        <Text as="p" color="secondary">
          Compară dovada cu numărul de membru și societatea declarate. Fiecare decizie intră în audit log.
          Fișierul se șterge automat după perioada de retenție; rămâne doar data verificării.
        </Text>
      </VStack>

      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}
      {proofs === null && !error && <Spinner label="Se încarcă coada…" />}

      {proofs !== null && proofs.length === 0 && (
        <EmptyState headingLevel={2} icon="checkDouble" title="Nicio dovadă de verificat" description="Când un membru încarcă o dovadă, apare aici." />
      )}

      {proofs !== null && proofs.length > 0 && (
        <Grid columns={{minWidth: 320, max: 2, repeat: 'fit'}} gap={4} width="100%">
          <List hasDividers aria-label="Dovezi de apartenență">
            {proofs.map(item => (
              <ListItem
                key={item.id}
                label={<Text weight="medium">{item.memberName ?? 'Membru fără nume'} · {item.societyName}</Text>}
                description={<Text type="supporting" color="secondary">
                  Nr. membru {item.memberNumber ?? 'necompletat'} · {formatDateTime(item.uploadedAt)}
                </Text>}
                isSelected={item.id === selectedId}
                onClick={() => {
                  setSelectedId(item.id);
                  setNotice('');
                  setError('');
                }}
              />
            ))}
          </List>

          {selected && (
            <Card padding={5}>
              <VStack gap={4} hAlign="start" width="100%">
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Badge label="În verificare" variant="warning" />
                  <Text type="label" color="secondary">{selected.mime} · {formatSize(selected.size)}</Text>
                </HStack>

                <Grid columns={{minWidth: 140, max: 3, repeat: 'fit'}} gap={4} width="100%">
                  <VStack gap={0.5} hAlign="start">
                    <Text type="label" color="secondary">Membru</Text>
                    <Text weight="medium">{selected.memberName ?? '—'}</Text>
                  </VStack>
                  <VStack gap={0.5} hAlign="start">
                    <Text type="label" color="secondary">Societate</Text>
                    <Text weight="medium">{selected.societyName}</Text>
                  </VStack>
                  <VStack gap={0.5} hAlign="start">
                    <Text type="label" color="secondary">Număr de membru declarat</Text>
                    <Text weight="medium">{selected.memberNumber ?? 'necompletat'}</Text>
                  </VStack>
                </Grid>

                {selected.suggestion && (
                  <Banner status="info" title="Sugestie automată (nu decide)" description={selected.suggestion.note} />
                )}

                <VStack gap={2} hAlign="start" width="100%">
                  <Text type="label" color="accent">Dovada încărcată</Text>
                  <AspectRatio ratio={3 / 2} fit="contain">
                    {selected.mime === 'application/pdf' ? (
                      <iframe
                        key={selected.id}
                        title="Dovada de membru (PDF)"
                        src={selected.fileUrl}
                        width="100%"
                        height="100%"
                        frameBorder={0}
                      />
                    ) : (
                      <img
                        key={selected.id}
                        alt="Dovada de membru încărcată"
                        src={selected.fileUrl}
                        width="100%"
                        height="100%"
                      />
                    )}
                  </AspectRatio>
                  <Button label="Deschide într-o filă nouă" size="sm" href={selected.fileUrl} target="_blank" rel="noopener noreferrer" />
                </VStack>

                <TextArea
                  label="Motiv (obligatoriu la respingere)"
                  description="Spune-i membrului ce să încarce sau să corecteze. Textul îi apare exact așa."
                  value={reason}
                  rows={3}
                  maxLength={500}
                  onChange={setReason}
                />

                <HStack gap={2} wrap="wrap">
                  <Button
                    label="Aprobă apartenența"
                    variant="primary"
                    isDisabled={isBusy}
                    onClick={() => void decide('approve')}
                  />
                  <Button
                    label="Respinge"
                    isDisabled={isBusy || reason.trim().length < minReason}
                    onClick={() => void decide('reject')}
                  />
                </HStack>
                {reason.trim().length < minReason && (
                  <Text type="label" color="secondary">Pentru a respinge, scrie un motiv de cel puțin 10 caractere.</Text>
                )}
              </VStack>
            </Card>
          )}
        </Grid>
      )}
    </>
  );
}
