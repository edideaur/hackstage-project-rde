import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useCallback, useEffect, useState} from 'react';
import {proposalsPath} from '../../quorum/navigation';
import {memberPaths, proposalPath} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type Proposal = {
  id: string;
  society: {id: string; name: string};
  title: string;
  summary: string;
  rationale: string;
  sources: Array<{label: string; url: string}>;
  status: string;
  threshold: number | null;
  thresholdNote: string | null;
  isSample: boolean;
  backers: number;
  proposerName: string;
  namedBackers: string[];
  // null = not backing; false = backing anonymously; true = backing by name.
  myBacking: boolean | null;
};

const POLL_MS = 5000;

const statusLabels: Record<string, string> = {
  open: 'Se strâng susțineri',
  closed: 'Închisă',
  rejected: 'Respinsă',
  draft: 'Ciornă',
};

export default function ProposalDetailPage({id}: {id: string}) {
  const {isSignedIn} = useMemberSession();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/proposal?id=${encodeURIComponent(id)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Propunerea nu a putut fi încărcată.');
      setProposal(data.proposal as Proposal);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Propunerea nu a putut fi încărcată.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load, isSignedIn]);

  async function back(named?: boolean) {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch('/api/member/backing', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(named === undefined ? {proposalId: id} : {proposalId: id, named}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Susținerea nu a putut fi salvată.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Susținerea nu a putut fi salvată.');
    } finally {
      setIsBusy(false);
    }
  }

  async function withdraw() {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/member/backing?proposalId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Susținerea nu a putut fi retrasă.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Susținerea nu a putut fi retrasă.');
    } finally {
      setIsBusy(false);
    }
  }

  async function share() {
    if (!proposal) return;
    const url = `${window.location.origin}${proposalPath(proposal.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({title: proposal.title, text: proposal.summary, url});
        return;
      }
    } catch {
      return; // The member dismissed the share sheet.
    }
    // No Web Share API: fall back to WhatsApp.
    const text = `${proposal.title} — ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setNotice('Se deschide WhatsApp cu linkul propunerii.');
  }

  if (isLoading) {
    return (
      <MemberPage eyebrow="Propunere" title="Se încarcă propunerea…" backHref={proposalsPath} backLabel="Toate propunerile">
        <Text color="secondary">Se încarcă…</Text>
      </MemberPage>
    );
  }

  if (!proposal) {
    return (
      <MemberPage eyebrow="Propunere" title="Propunerea nu a fost găsită" backHref={proposalsPath} backLabel="Toate propunerile">
        <EmptyState
          headingLevel={2}
          icon="check"
          title="Pagina nu există"
          description={error || 'Linkul poate fi vechi sau greșit.'}
          actions={<Button label="Vezi propunerile" href={proposalsPath} />}
        />
      </MemberPage>
    );
  }

  const isOpen = proposal.status === 'open';
  const isBacking = proposal.myBacking !== null;
  const isNamed = proposal.myBacking === true;
  const thresholdKnown = proposal.threshold !== null;
  const remaining = thresholdKnown ? Math.max(0, (proposal.threshold ?? 0) - proposal.backers) : null;

  return (
    <MemberPage
      eyebrow={`Propunere · ${proposal.society.name}`}
      title={proposal.title}
      description={proposal.summary}
      backHref={proposalsPath}
      backLabel="Toate propunerile">
      {proposal.isSample && (
        <Banner
          status="info"
          title="Prototip"
          description="Susținerile se înregistrează în prototip, dar propunerea nu este trimisă societății."
        />
      )}
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <HStack gap={2} wrap="wrap">
            <Badge label={statusLabels[proposal.status] ?? proposal.status} variant={isOpen ? 'info' : 'neutral'} />
            <Badge label={proposal.society.name} variant="neutral" />
          </HStack>
          <Text type="label" color="secondary">Propusă de {proposal.proposerName}</Text>

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">De ce</Text>
            <Text as="p">{proposal.rationale}</Text>
          </VStack>

          {proposal.sources.length > 0 && (
            <VStack gap={2} hAlign="start">
              <Text type="label" color="accent">Surse</Text>
              {proposal.sources.map(source => (
                <Button
                  key={source.url}
                  label={source.label}
                  size="sm"
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              ))}
            </VStack>
          )}
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold" aria-live="polite">{proposal.backers}</Text>
              <Text type="label" color="secondary">susțineri înregistrate</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{thresholdKnown ? proposal.threshold : 'prag de confirmat'}</Text>
              <Text type="label" color="secondary">
                {thresholdKnown ? `prag statutory · mai lipsesc ${remaining}` : 'pragul statutory'}
              </Text>
            </VStack>
          </HStack>
          {proposal.thresholdNote && <Text type="label" color="secondary">{proposal.thresholdNote}</Text>}

          {isOpen ? (
            isSignedIn ? (
              <VStack gap={3} hAlign="start">
                <HStack gap={2} wrap="wrap">
                  {isBacking ? (
                    <Button label="Retrag susținerea" isDisabled={isBusy} onClick={() => void withdraw()} />
                  ) : (
                    <Button label="Susțin propunerea" variant="primary" isDisabled={isBusy} onClick={() => void back()} />
                  )}
                  <Button label="Distribuie" onClick={() => void share()} />
                </HStack>
                {isBacking && (
                  <CheckboxInput
                    label="Vreau să apar ca susținător"
                    description="Numele tău apare în lista publică de mai jos. Implicit rămâi anonim."
                    value={isNamed}
                    isDisabled={isBusy}
                    onChange={value => void back(value)}
                  />
                )}
              </VStack>
            ) : (
              <HStack gap={2} wrap="wrap">
                <Button label="Intră în cont ca să susții" variant="primary" href={memberPaths.join} />
                <Button label="Distribuie" onClick={() => void share()} />
              </HStack>
            )
          ) : (
            <Text color="secondary">Propunerea nu mai primește susțineri.</Text>
          )}

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">Susținători care au ales să apară</Text>
            {proposal.namedBackers.length === 0 ? (
              <Text color="secondary">Nimeni nu a ales încă să apară cu numele. Ceilalți susținători rămân anonimi.</Text>
            ) : (
              <Text as="p">{proposal.namedBackers.join(', ')}</Text>
            )}
          </VStack>
        </VStack>
      </Card>

      <Card padding={5} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">Ce se întâmplă la prag</Text>
          <Text as="p">
            Când numărul de susțineri atinge pragul din statut, propunerea poate fi depusă la societate.
            Quorum nu o trimite societății în locul tău și nu o trimite încă: pasul acesta rămâne al
            membrilor și al societății. Susținerea nu este un vot oficial.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
