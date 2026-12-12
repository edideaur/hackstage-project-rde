import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Text} from '@astryxdesign/core/Text';
import {useCallback, useEffect, useState} from 'react';
import {useMemberSession} from './session';

type PackStatus = {
  readiness: 'ready' | 'preview';
  isPreview: boolean;
  previewReasons: string[];
  threshold: {
    state: 'unknown' | 'unverified' | 'confirmed';
    value: number | null;
    citation: {document: string; page: number; quote: string} | null;
    reason: string | null;
  };
  backers: {total: number; named: number; anonymous: number};
  checklist: Array<{item: string; required: boolean; note: string; confirmed: boolean}>;
  deadlineNote: string;
  deadline: {assemblyTitle: string; proposalDeadline: string; isSample: boolean} | null;
  coverLetterConfirmed: boolean;
  packVersion: number;
  lastPrepared: {id: string; preparedAt: string; packVersion: number; backersTotal: number; namedCount: number} | null;
};

const dateFormat = new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'});

// Only the proposer can load the pack status; for everyone else the endpoint
// answers 401/403 and this block renders nothing.
export default function ProposalPack({proposalId}: {proposalId: string}) {
  const {isSignedIn} = useMemberSession();
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const base = `/api/member/proposals/pack?id=${encodeURIComponent(proposalId)}`;

  const load = useCallback(async () => {
    if (!isSignedIn) {
      setStatus(null);
      return;
    }
    try {
      const response = await fetch(`${base}&format=json`, {credentials: 'same-origin', cache: 'no-store'});
      setStatus(response.ok ? (await response.json()) as PackStatus : null);
    } catch {
      setStatus(null);
    }
  }, [base, isSignedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  async function download(format: 'zip' | 'cover') {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch(`${base}&format=${format}`, {credentials: 'same-origin'});
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error((data as {message?: string} | null)?.message ?? 'Pachetul nu a putut fi descărcat.');
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `pachet.${format === 'zip' ? 'zip' : 'pdf'}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pachetul nu a putut fi descărcat.');
    } finally {
      setIsBusy(false);
    }
  }

  async function markPrepared() {
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/member/proposals/pack/prepared', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({proposalId}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Nu am putut marca pachetul ca pregătit.');
      setNotice('Pachetul a fost marcat ca pregătit. Quorum nu l-a depus: îl trimiți tu societății.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut marca pachetul ca pregătit.');
    } finally {
      setIsBusy(false);
    }
  }

  if (!status) return null;

  const {threshold, backers} = status;
  const isReady = status.readiness === 'ready';
  const thresholdLabel = isReady
    ? 'Prag atins'
    : threshold.state === 'confirmed'
      ? 'Sub prag'
      : 'Prag neconfirmat';

  return (
    <Card padding={6}>
      <VStack gap={4} hAlign="start" width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text type="label" color="accent">Pachet de depunere (doar pentru propunător)</Text>
          <Badge label={thresholdLabel} variant={isReady ? 'success' : 'warning'} />
          <Badge label={`Versiunea ${status.packVersion}`} variant="neutral" />
        </HStack>

        {isReady ? (
          <Banner
            status="success"
            title="Pragul statutar este confirmat și atins"
            description="Poți descărca pachetul, apoi îl trimiți tu societății. Quorum nu îl depune și nu îl înregistrează la societate."
          />
        ) : (
          <Banner
            status="warning"
            title="Pachetul nu poate fi descărcat încă"
            description={`${status.previewReasons.join(' ')} Previzualizarea de mai jos arată progresul, cerințele și termenul.`}
          />
        )}
        {error && <Banner status="error" title={error} role="alert" />}
        {notice && <Banner status="success" title={notice} role="status" />}

        {threshold.state === 'confirmed' && threshold.value !== null ? (
          <ProgressBar
            label="Susțineri față de pragul statutar"
            value={Math.min(backers.total, threshold.value)}
            max={threshold.value}
            hasValueLabel
            formatValueLabel={(value, max) => `${backers.total} din ${max}`}
            variant={isReady ? 'success' : 'accent'}
          />
        ) : (
          <Text as="p" color="secondary">
            {backers.total} susțineri. Pragul statutar este de confirmat din statut, așa că nu îl afișăm ca număr oficial.
          </Text>
        )}
        {threshold.state === 'confirmed' && threshold.citation && (
          <Text as="p" type="label" color="secondary">
            Prag conform {threshold.citation.document}, p. {threshold.citation.page}: „{threshold.citation.quote}”
          </Text>
        )}
        {threshold.state === 'unverified' && threshold.reason && (
          <Text as="p" type="label" color="secondary">
            {`${threshold.reason} Pragul propus (${threshold.value}) este o ipoteză de lucru, nu o valoare oficială.`}
          </Text>
        )}
        {threshold.state === 'unknown' && threshold.reason && (
          <Text as="p" type="label" color="secondary">{threshold.reason}</Text>
        )}
        <Text as="p" type="label" color="secondary">
          În pachet apar cu numele doar cei {backers.named} susținători care au ales asta; ceilalți {backers.anonymous} rămân anonimi.
        </Text>

        <VStack gap={2} hAlign="start" width="100%">
          <Text type="label" color="accent">Ce cere societatea</Text>
          <VStack gap={3} hAlign="start" width="100%">
            {status.checklist.map(entry => (
              <VStack key={entry.item} gap={0.5} hAlign="start" width="100%">
                <Text as="p" weight="medium">{entry.item}</Text>
                <Text as="p" type="label" color="secondary">
                  {`${entry.required ? 'Obligatoriu' : 'Opțional'}${entry.confirmed ? '' : ' · neconfirmat, de confirmat din statut'}`}
                </Text>
              </VStack>
            ))}
          </VStack>
        </VStack>

        <VStack gap={1} hAlign="start">
          <Text type="label" color="accent">Termen</Text>
          <Text as="p">{status.deadlineNote}</Text>
          {status.deadline && (
            <Text as="p" color="secondary">
              {status.deadline.assemblyTitle}: propuneri până la {dateFormat.format(new Date(status.deadline.proposalDeadline))}
              {status.deadline.isSample ? ' (dată demonstrativă)' : ''}
            </Text>
          )}
        </VStack>

        {isReady && (
          <VStack gap={1} hAlign="start" width="100%">
            <Text type="label" color="accent">Cum îl trimiți</Text>
            <Text as="p">1. Descarcă pachetul ZIP și verifică lista de cerințe.</Text>
            <Text as="p">2. Semnează scrisoarea de însoțire și completează numărul de membru.</Text>
            <Text as="p">3. Trimite pachetul societății, la adresa sau sediul indicat în listă.</Text>
            <Text as="p">4. Marchează aici „Pregătit”, ca să știi ce ai trimis. Depunerea o confirmă doar societatea.</Text>
          </VStack>
        )}

        {status.lastPrepared && (
          <Text as="p" color="secondary">
            Marcat ca pregătit la {dateFormat.format(new Date(status.lastPrepared.preparedAt))}, versiunea pachetului{' '}
            {status.lastPrepared.packVersion}, cu {status.lastPrepared.backersTotal} susțineri ({status.lastPrepared.namedCount} numiți).
            Nu înseamnă că societatea l-a primit sau l-a acceptat.
          </Text>
        )}

        <HStack gap={2} wrap="wrap">
          <Button
            label="Descarcă pachetul"
            variant="primary"
            isDisabled={isBusy || !isReady}
            onClick={() => void download('zip')}
          />
          <Button
            label="Scrisoarea de însoțire (PDF)"
            variant="secondary"
            isDisabled={isBusy || !isReady}
            onClick={() => void download('cover')}
          />
          <Button
            label="Marchează ca pregătit"
            variant="secondary"
            isDisabled={isBusy || !isReady}
            onClick={() => void markPrepared()}
          />
        </HStack>
        {!isReady && (
          <Text as="p" type="label" color="secondary">
            Descărcarea și „Marchează ca pregătit” se activează după ce pragul statutar este confirmat cu citare și atins.
          </Text>
        )}
      </VStack>
    </Card>
  );
}
