import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {useCallback, useEffect, useState} from 'react';
import {proposalsPath} from '../../quorum/navigation';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';
import {ReportProposal, RequestedAction} from './proposal-moderation';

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
  namedBackers: string[];
  proposerName: string;
  requestedAction?: string | null;
  myBacking: boolean | null;
  myNamed: boolean | null;
  createdAt: string;
};

const statusLabels: Record<string, string> = {
  open: 'Se strâng susțineri',
  closed: 'Închisă',
  rejected: 'Respinsă',
  draft: 'Ciornă',
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function ProposalDetailPage({id}: {id: string}) {
  const {isSignedIn, member} = useMemberSession();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [named, setNamed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/proposal?id=${encodeURIComponent(id)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Propunerea nu a putut fi încărcată.');
      setProposal(data.proposal as Proposal);
      setNamed(data.proposal.myNamed === true);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Propunerea nu a putut fi încărcată.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, isSignedIn]);

  async function back(namedValue: boolean) {
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/member/backing', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({proposalId: id, named: namedValue}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Susținerea nu a putut fi salvată.');
      setNotice('Susținerea a fost înregistrată.');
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
    setNotice('');
    try {
      const response = await fetch(`/api/member/backing?proposalId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Susținerea nu a putut fi retrasă.');
      setNotice('Susținerea a fost retrasă.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Susținerea nu a putut fi retrasă.');
    } finally {
      setIsBusy(false);
    }
  }

  async function changeNamed(value: boolean) {
    setNamed(value);
    if (proposal?.myBacking) await back(value);
  }

  async function share() {
    const url = `${window.location.origin}${proposalsPath}/${id}`;
    try {
      if (navigator.share) {
        await navigator.share({title: proposal?.title ?? 'Propunere Quorum', url});
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
        setNotice('Linkul propunerii a fost copiat.');
      } catch {
        window.open(`https://wa.me/?text=${encodeURIComponent(`${proposal?.title ?? 'Propunere Quorum'} — ${url}`)}`, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // The share sheet was dismissed.
    }
  }

  if (isLoading) {
    return (
      <MemberPage eyebrow="Propunere" title="Se încarcă propunerea…" description="">
        <Text color="secondary">Se încarcă sursele și susținerile…</Text>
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
  const isBacked = proposal.myBacking === true;

  return (
    <MemberPage
      eyebrow={`Propunere · ${proposal.society.name}`}
      title={proposal.title}
      description={proposal.summary}
      backHref={proposalsPath}
      backLabel="Toate propunerile"
      actions={<Button label="Distribuie" onClick={() => void share()} />}>
      {proposal.isSample && (
        <Banner
          status="info"
          title="Propunere demonstrativă"
          description="Textul și sursele sunt reale, dar propunerea nu a fost încă trimisă societății. Pragul real din statutul societății este de confirmat."
        />
      )}
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%">
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Badge label={statusLabels[proposal.status] ?? proposal.status} variant={isOpen ? 'info' : 'neutral'} />
            <Badge label={proposal.society.name} variant="neutral" />
            {proposal.isSample && <Badge label="Demonstrativ" variant="warning" />}
            <Text type="label" color="secondary">Propusă de {proposal.proposerName}</Text>
          </HStack>

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">De ce</Text>
            <Text as="p">{proposal.rationale}</Text>
          </VStack>

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">Surse</Text>
            {proposal.sources.length > 0 ? (
              <HStack gap={2} wrap="wrap">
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
              </HStack>
            ) : (
              <Text color="secondary">Sursele vor fi adăugate înainte de publicare.</Text>
            )}
          </VStack>

          <RequestedAction text={proposal.requestedAction} />

          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{proposal.backers}</Text>
              <Text type="label" color="secondary">susțineri</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{proposal.threshold ?? '?'}</Text>
              <Text type="label" color="secondary">{proposal.isSample ? 'prag demonstrativ' : 'prag statutar'}</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="lg" weight="semibold">{formatDate(proposal.createdAt)}</Text>
              <Text type="label" color="secondary">publicată</Text>
            </VStack>
          </HStack>
          {proposal.thresholdNote && <Text type="label" color="secondary">{proposal.thresholdNote}</Text>}
          <Text as="p" color="secondary">
            {proposal.threshold
              ? `La ${proposal.threshold} susțineri, propunerea poate fi pregătită pentru depunere. Quorum pregătește documentele, dar nu le depune în locul tău.`
              : 'Pragul se confirmă din statutul societății. Până atunci, susținerile arată sprijinul pentru idee, nu declanșează o procedură oficială.'}
          </Text>

          {isOpen && (
            isSignedIn ? (
              <VStack gap={3} hAlign="start" width="100%">
                <CheckboxInput
                  label="Vreau să apar ca susținător"
                  description="Implicit, susținerea este anonimă. Numele apare public doar dacă bifezi."
                  value={named}
                  onChange={next => void changeNamed(next)}
                />
                <HStack gap={2} wrap="wrap">
                  {isBacked ? (
                    <Button
                      label="Retrage susținerea"
                      variant="secondary"
                      isDisabled={isBusy}
                      onClick={() => void withdraw()}
                    />
                  ) : (
                    <Button
                      label="Susțin propunerea"
                      variant="primary"
                      isDisabled={isBusy}
                      onClick={() => void back(named)}
                    />
                  )}
                  <Text type="label" color="secondary">
                    {member?.name ? `Susții ca ${member.name}.` : 'Susținerea este legată de contul tău.'}
                  </Text>
                </HStack>
              </VStack>
            ) : (
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Text color="secondary">Intră în cont ca să susții propunerea.</Text>
                <Button label="Intră în cont" size="sm" href={memberPaths.join} />
              </HStack>
            )
          )}

          <VStack gap={2} hAlign="start" width="100%">
            <Text type="label" color="accent">Susținători care au ales să apară cu numele</Text>
            {proposal.namedBackers.length > 0 ? (
              <List hasDividers>
                {proposal.namedBackers.map(name => (
                  <ListItem key={name} label={<Text weight="medium">{name}</Text>} />
                ))}
              </List>
            ) : (
              <Text color="secondary">Niciun susținător nu a ales să apară cu numele.</Text>
            )}
          </VStack>

          <ReportProposal proposalId={proposal.id} />

          <Text type="label" color="secondary">
            Susținerea este un semnal public, nu un vot oficial în adunarea generală. Quorum nu trimite propunerea societății în locul tău.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
