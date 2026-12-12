import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useCallback, useEffect, useState} from 'react';
import {memberPaths, proposalPath} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type Proposal = {
  id: string;
  society: {id: string; name: string};
  title: string;
  summary: string;
  status: string;
  threshold: number | null;
  thresholdNote: string | null;
  isSample: boolean;
  backers: number;
  myBacking: boolean | null;
};

const POLL_MS = 5000;

const statusLabels: Record<string, string> = {
  open: 'Se strâng susțineri',
  closed: 'Închisă',
  rejected: 'Respinsă',
  draft: 'Ciornă',
};

function BackerCount({value}: {value: number}) {
  return <Text size="2xl" weight="semibold" role="status">{value}</Text>;
}

export default function ProposalsPage() {
  const {isSignedIn} = useMemberSession();
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/proposals', {credentials: 'same-origin', cache: 'no-store'});
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Propunerile nu au putut fi încărcate.');
      setProposals(data.proposals as Proposal[]);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Propunerile nu au putut fi încărcate.');
    }
  }, []);

  // Poll every 5 seconds while the tab is visible, and refresh on return.
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, isSignedIn]);

  async function toggleBacking(proposal: Proposal) {
    setBusyId(proposal.id);
    setError('');
    try {
      const isBacked = proposal.myBacking === true;
      const response = await fetch(
        isBacked
          ? `/api/member/backing?proposalId=${encodeURIComponent(proposal.id)}`
          : '/api/member/backing',
        isBacked
          ? {method: 'DELETE', credentials: 'same-origin'}
          : {
              method: 'PUT',
              credentials: 'same-origin',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({proposalId: proposal.id}),
            },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Susținerea nu a putut fi salvată.');
      setProposals(current => current?.map(item => item.id === proposal.id
        ? {...item, myBacking: data.myBacking, backers: data.backers}
        : item) ?? current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Susținerea nu a putut fi salvată.');
    } finally {
      setBusyId(null);
    }
  }

  async function share(proposal: Proposal) {
    const url = `${window.location.origin}${proposalPath(proposal.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({title: proposal.title, url});
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice('Linkul propunerii a fost copiat.');
    } catch {
      // The member dismissed the share sheet, or the clipboard is unavailable.
    }
  }

  const open = proposals?.filter(item => item.status === 'open') ?? [];
  const closed = proposals?.filter(item => item.status !== 'open' && item.status !== 'draft') ?? [];

  function renderCard(proposal: Proposal) {
    const isOpen = proposal.status === 'open';
    const isBacked = proposal.myBacking === true;
    return (
      <Card key={proposal.id} padding={6}>
        <VStack gap={4} hAlign="start">
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Badge label={statusLabels[proposal.status] ?? proposal.status} variant={isOpen ? 'info' : 'neutral'} />
            <Badge label={proposal.society.name} variant="neutral" />
            {proposal.isSample && <Badge label="Demonstrativ" variant="warning" />}
          </HStack>
          <Text size="xl" weight="semibold">{proposal.title}</Text>
          <Text as="p" color="secondary">{proposal.summary}</Text>
          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <BackerCount value={proposal.backers} />
              <Text type="label" color="secondary">susțineri înregistrate</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{proposal.threshold ?? '?'}</Text>
              <Text type="label" color="secondary">{proposal.isSample ? 'prag demonstrativ' : 'prag statutar'}</Text>
            </VStack>
          </HStack>
          {proposal.thresholdNote && (
            <Text type="label" color="secondary">{proposal.thresholdNote}</Text>
          )}
          <HStack gap={2} wrap="wrap">
            {isOpen && (isSignedIn ? (
              <Button
                label={isBacked ? 'Ai susținut · retrage' : 'Susține'}
                variant={isBacked ? 'secondary' : 'primary'}
                isDisabled={busyId === proposal.id}
                onClick={() => void toggleBacking(proposal)}
              />
            ) : (
              <Button label="Intră în cont ca să susții" variant="primary" href={memberPaths.join} />
            ))}
            <Button label="Citește propunerea" href={proposalPath(proposal.id)} />
            <Button label="Distribuie" onClick={() => void share(proposal)} />
          </HStack>
        </VStack>
      </Card>
    );
  }

  return (
    <MemberPage
      eyebrow="Propuneri ale membrilor"
      title="Idei care pot ajunge pe ordinea de zi."
      description="Poți citi propunerile fără cont. Susținerea cere cont și se afișează doar ca număr, nu ca nume. Quorum nu trimite propunerea societății în locul tău."
      actions={
        <HStack gap={2} wrap="wrap">
          <Button label="Propune" variant="primary" href={memberPaths.proposalNew} />
          <Button label="Nota de confidențialitate" size="sm" href={memberPaths.privacy} />
        </HStack>
      }>
      {error && <Banner status="error" title={error} role="alert" />}
      {notice && <Banner status="success" title={notice} role="status" />}

      {proposals === null && !error && (
        <Text color="secondary" role="status">Se încarcă propunerile…</Text>
      )}

      {proposals !== null && open.length === 0 && (
        <EmptyState
          headingLevel={2}
          icon="check"
          title="Nicio propunere deschisă acum"
          description="Când membrii deschid o propunere nouă, o vei găsi aici. Poți reveni oricând."
        />
      )}

      {open.length > 0 && <VStack gap={4} width="100%">{open.map(renderCard)}</VStack>}

      {closed.length > 0 && (
        <VStack gap={4} width="100%">
          <Text type="label" color="secondary">Propuneri închise</Text>
          {closed.map(renderCard)}
        </VStack>
      )}

      <Text color="secondary" type="label">
        Numărul de mai sus arată susținerea membrilor, nu un vot oficial. O propunere este o idee a
        membrilor, nu un vot în adunarea generală. Pragul și procedura diferă de la o societate la alta.
        Numărul se actualizează automat la câteva secunde.
      </Text>
    </MemberPage>
  );
}
