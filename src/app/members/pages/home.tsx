import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useRef, useState} from 'react';
import {useLocation} from 'react-router';
import {assembliesPath, proposalsPath, societiesPath} from '../../quorum/navigation';
import {memberPaths} from '../navigation';
import {useMemberSession, type DeletedAccountSummary} from '../session';
import {MemberPage, SectionHeading} from '../ui';

type Assembly = {
  id: string;
  society: {id: string; name: string};
  title: string;
  date: string;
  place: string;
  proxyDeadline: string | null;
  agendaCount: number;
  isSample: boolean;
};

type Proposal = {
  id: string;
  society: {id: string; name: string};
  title: string;
  summary: string;
  status: string;
  backers: number;
  isSample: boolean;
};

type Society = {
  id: string;
  name: string;
  collects: string;
  membershipStatus: string | null;
};

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function membershipLabel(status: string | null) {
  if (status === 'verified') return 'Verificată';
  if (status === 'pending') return 'În verificare';
  if (status === 'rejected') return 'Respinsă';
  if (status === 'claimed') return 'Adăugată';
  return 'Neconectată';
}

export default function MemberHome() {
  const {member, memberships, isSignedIn} = useMemberSession();
  const location = useLocation();
  const accountDeleted = (location.state as {accountDeleted?: DeletedAccountSummary} | null)?.accountDeleted;
  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const recordedHome = useRef(false);

  // One activation event per member. No anonymous visit is tracked.
  useEffect(() => {
    if (!isSignedIn || recordedHome.current) return;
    recordedHome.current = true;
    void fetch('/api/member/event', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({kind: 'home_visit'}),
    }).catch(() => {});
  }, [isSignedIn]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/assemblies', {credentials: 'same-origin'}).then(response => response.json()),
      fetch('/api/proposals', {credentials: 'same-origin'}).then(response => response.json()),
      fetch('/api/societies', {credentials: 'same-origin'}).then(response => response.json()),
    ])
      .then(([assemblyData, proposalData, societyData]: [
        {assemblies?: Assembly[]},
        {proposals?: Proposal[]},
        {societies?: Society[]},
      ]) => {
        if (!active) return;
        setAssemblies(assemblyData.assemblies ?? []);
        setProposals((proposalData.proposals ?? []).filter(proposal => proposal.status === 'open'));
        setSocieties(societyData.societies ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const nextAssembly = assemblies.find(assembly => new Date(assembly.date).getTime() >= Date.now()) ?? assemblies[0];
  const openProposal = proposals[0];
  const mySocieties = isSignedIn
    ? societies.filter(society => memberships.some(item => item.societyId === society.id))
    : societies;

  return (
    <MemberPage
      eyebrow={isSignedIn && member?.name ? `Salut, ${member.name}` : 'Quorum · Spațiul artiștilor'}
      title="Deciziile care îți afectează drepturile, pe înțelesul tău."
      description="Vezi ce se votează, ce înseamnă pentru tine și cum poți participa. Poți citi totul și fără cont."
      actions={
        isSignedIn ? (
          <>
            <Button label="Vezi următoarea adunare" variant="primary" href={assembliesPath} />
            <Button label="Vezi propunerile" href={proposalsPath} />
          </>
        ) : (
          <>
            <Button label="Intră în cont" variant="primary" href={memberPaths.join} />
            <Button label="Vezi următoarea adunare" href={assembliesPath} />
          </>
        )
      }>
      <Banner
        status="info"
        title="Prototip pentru hackathon"
        description="Adunarea, propunerea, susținerile, intențiile de vot și sumele afișate sunt demonstrative până la confirmarea convocatorului oficial. Quorum nu ține voturi și nu primește procuri."
      />

      {accountDeleted && (
        <Banner
          status="success"
          title="Contul a fost șters"
          description={`Am șters ${accountDeleted.memberships} apartenențe, ${accountDeleted.intentions} intenții de vot, ${accountDeleted.backings} susțineri, ${accountDeleted.proxyForms} formulare de procură pregătite, ${accountDeleted.feedback} răspunsuri de feedback și ${accountDeleted.sessions} sesiuni. Contoarele anonime rămân, fără numele tău.`}
        />
      )}

      <Grid columns={{minWidth: 220, max: 2, repeat: 'fit'}} gap={5} align="start" width="100%">
        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Icon icon="calendar" size="lg" />
              <Badge label="Urmează" variant="info" />
              {nextAssembly?.isSample && <Badge label="Demonstrativ" variant="warning" />}
            </HStack>
            {isLoading ? (
              <Text color="secondary" role="status">Se încarcă adunarea…</Text>
            ) : nextAssembly ? (
              <>
                <Text type="label" color="accent">{nextAssembly.society.name} · Adunare generală</Text>
                <Text size="lg" weight="semibold">{nextAssembly.title}</Text>
                <Text as="p" color="secondary">
                  {formatDate(nextAssembly.date)} · {nextAssembly.place}
                </Text>
                <Text type="label" color="secondary">
                  {nextAssembly.agendaCount} puncte pe ordinea de zi · termen procuri {formatDate(nextAssembly.proxyDeadline)}
                </Text>
                <Button
                  label="Deschide agenda"
                  variant="primary"
                  href={`${assembliesPath}/${nextAssembly.id}`}
                />
              </>
            ) : (
              <>
                <Text size="lg" weight="semibold">Nicio adunare publicată</Text>
                <Text as="p" color="secondary">
                  Când o societate publică o convocare, o vei vedea aici cu agenda explicată și termenele.
                </Text>
                <Button label="Vezi societățile" href={societiesPath} />
              </>
            )}
          </VStack>
        </Card>

        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Icon icon="check" size="lg" />
              <Badge label="Se strâng susțineri" variant="neutral" />
              {openProposal?.isSample && <Badge label="Demonstrativ" variant="warning" />}
            </HStack>
            {isLoading ? (
              <Text color="secondary" role="status">Se încarcă propunerea…</Text>
            ) : openProposal ? (
              <>
                <Text type="label" color="accent">{openProposal.society.name} · Propunere de membru</Text>
                <Text size="lg" weight="semibold">{openProposal.title}</Text>
                <Text as="p" color="secondary">{openProposal.summary}</Text>
                <Text weight="semibold">{openProposal.backers} susțineri</Text>
                <Button
                  label="Vezi propunerea"
                  href={`${proposalsPath}/${openProposal.id}`}
                />
              </>
            ) : (
              <>
                <Text size="lg" weight="semibold">Nicio propunere deschisă</Text>
                <Text as="p" color="secondary">Propunerile membrilor apar aici când sunt publicate.</Text>
                <Button label="Vezi toate propunerile" href={proposalsPath} />
              </>
            )}
          </VStack>
        </Card>
      </Grid>

      <VStack gap={3} width="100%">
        <SectionHeading
          title={isSignedIn ? 'Societățile tale' : 'Societăți de gestiune colectivă'}
          description={
            isSignedIn
              ? 'Starea apartenenței și documentele relevante pentru fiecare.'
              : 'Alege societățile din care faci parte ca să vezi adunările și documentele relevante.'
          }
          action={<Button label="Toate societățile" size="sm" href={societiesPath} />}
        />
        <List hasDividers>
          {mySocieties.length === 0 && isLoading ? (
            <ListItem label={<Text color="secondary" role="status">Se încarcă societățile…</Text>} />
          ) : mySocieties.length === 0 ? (
            <ListItem
              label={<Text weight="medium">Nu ai adăugat încă o societate</Text>}
              description={<Text color="secondary">Alege societățile din care faci parte din contul tău.</Text>}
              endContent={<Button label="Adaugă" size="sm" href={memberPaths.join} />}
            />
          ) : (
            mySocieties.map(society => (
              <ListItem
                key={society.id}
                label={<Text weight="medium">{society.name}</Text>}
                description={<Text color="secondary">{society.collects}</Text>}
                endContent={<Badge label={membershipLabel(society.membershipStatus)} variant={society.membershipStatus === 'verified' ? 'success' : 'neutral'} />}
              />
            ))
          )}
        </List>
      </VStack>

      <Card padding={6} variant="muted">
        <HStack gap={6} wrap="wrap" hAlign="between" vAlign="center">
          <VStack gap={2} hAlign="start" maxWidth={560}>
            <Text type="label" color="accent">Drepturi și plăți</Text>
            <Text size="lg" weight="semibold">Cât ai câștigat și nu ți s-a plătit încă?</Text>
            <Text as="p" color="secondary">
              O estimare construită din datele de monitorizare, cu formula la vedere. Nu este o sumă confirmată de societate. În prototip, cifrele sunt demonstrative.
            </Text>
          </VStack>
          <Button label="Vezi estimarea" href={memberPaths.earnings} />
        </HStack>
      </Card>

      <Text color="secondary" type="label">
        Quorum nu votează în numele tău, nu primește procuri și nu trimite datele tale către societăți sau labeluri.
      </Text>
    </MemberPage>
  );
}
