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
import {useCopy} from '../../i18n/provider';
import {PersonalMoneyCard} from '../../royalty/overview';
import type {MessageKey} from '../../i18n/messages/ro';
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

const membershipKeys: Record<string, MessageKey> = {
  verified: 'membership.verified',
  pending: 'membership.pending',
  rejected: 'membership.rejected',
  claimed: 'membership.claimed',
};

export default function MemberHome() {
  const copy = useCopy();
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
      eyebrow={isSignedIn && member?.name
        ? copy.t('home.eyebrowMember', {name: member.name})
        : copy.t('home.eyebrowGuest')}
      title={copy.t('home.title')}
      description={copy.t('home.description')}
      actions={
        isSignedIn ? (
          <>
            <Button label={copy.t('home.nextAssembly')} variant="primary" href={assembliesPath} />
            <Button label={copy.t('home.viewProposals')} href={proposalsPath} />
          </>
        ) : (
          <>
            <Button label={copy.t('common.signIn')} variant="primary" href={memberPaths.join} />
            <Button label={copy.t('home.nextAssembly')} href={assembliesPath} />
          </>
        )
      }>
      <Banner status="info" title={copy.t('home.bannerTitle')} description={copy.t('home.bannerBody')} />

      {accountDeleted && (
        <Banner
          status="success"
          title={copy.t('home.deletedTitle')}
          description={copy.t('home.deletedBody', {
            memberships: accountDeleted.memberships,
            intentions: accountDeleted.intentions,
            backings: accountDeleted.backings,
            proxies: accountDeleted.proxyForms,
            feedback: accountDeleted.feedback,
            sessions: accountDeleted.sessions,
          })}
        />
      )}
      {isSignedIn && member && <PersonalMoneyCard key={member.id} memberId={member.id} />}

      <Grid columns={{minWidth: 220, max: 2, repeat: 'fit'}} gap={5} align="start" width="100%">
        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Icon icon="calendar" size="lg" />
              <Badge label={copy.t('home.upcoming')} variant="info" />
              {nextAssembly?.isSample && <Badge label={copy.t('common.sample')} variant="warning" />}
            </HStack>
            {isLoading ? (
              <Text color="secondary" role="status">{copy.t('home.loadingAssembly')}</Text>
            ) : nextAssembly ? (
              <>
                <Text type="label" color="accent">
                  {copy.t('home.generalAssembly', {society: nextAssembly.society.name})}
                </Text>
                <Text size="lg" weight="semibold">{nextAssembly.title}</Text>
                <Text as="p" color="secondary">{copy.date(nextAssembly.date)} · {nextAssembly.place}</Text>
                <Text type="label" color="secondary">
                  {copy.t('home.agendaMeta', {
                    count: nextAssembly.agendaCount,
                    date: copy.date(nextAssembly.proxyDeadline),
                  })}
                </Text>
                <Button label={copy.t('home.openAgenda')} variant="primary" href={`${assembliesPath}/${nextAssembly.id}`} />
              </>
            ) : (
              <>
                <Text size="lg" weight="semibold">{copy.t('home.noAssemblyTitle')}</Text>
                <Text as="p" color="secondary">{copy.t('home.noAssemblyBody')}</Text>
                <Button label={copy.t('home.viewSocieties')} href={societiesPath} />
              </>
            )}
          </VStack>
        </Card>

        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Icon icon="check" size="lg" />
              <Badge label={copy.t('home.collecting')} variant="neutral" />
              {openProposal?.isSample && <Badge label={copy.t('common.sample')} variant="warning" />}
            </HStack>
            {isLoading ? (
              <Text color="secondary" role="status">{copy.t('home.loadingProposal')}</Text>
            ) : openProposal ? (
              <>
                <Text type="label" color="accent">
                  {copy.t('home.memberProposal', {society: openProposal.society.name})}
                </Text>
                <Text size="lg" weight="semibold">{openProposal.title}</Text>
                <Text as="p" color="secondary">{openProposal.summary}</Text>
                <Text weight="semibold">{copy.t('home.backers', {count: openProposal.backers})}</Text>
                <Button label={copy.t('home.viewProposal')} href={`${proposalsPath}/${openProposal.id}`} />
              </>
            ) : (
              <>
                <Text size="lg" weight="semibold">{copy.t('home.noProposalTitle')}</Text>
                <Text as="p" color="secondary">{copy.t('home.noProposalBody')}</Text>
                <Button label={copy.t('home.viewAllProposals')} href={proposalsPath} />
              </>
            )}
          </VStack>
        </Card>
      </Grid>

      <VStack gap={3} width="100%">
        <SectionHeading
          title={isSignedIn ? copy.t('home.mySocieties') : copy.t('home.societiesTitle')}
          description={isSignedIn ? copy.t('home.mySocietiesDescription') : copy.t('home.societiesDescription')}
          action={<Button label={copy.t('home.allSocieties')} size="sm" href={societiesPath} />}
        />
        <List hasDividers>
          {mySocieties.length === 0 && isLoading ? (
            <ListItem label={<Text color="secondary" role="status">{copy.t('home.loadingSocieties')}</Text>} />
          ) : mySocieties.length === 0 ? (
            <ListItem
              label={<Text weight="medium">{copy.t('home.noSocietyTitle')}</Text>}
              description={<Text color="secondary">{copy.t('home.noSocietyBody')}</Text>}
              endContent={<Button label={copy.t('home.add')} size="sm" href={memberPaths.join} />}
            />
          ) : (
            mySocieties.map(society => (
              <ListItem
                key={society.id}
                label={<Text weight="medium">{society.name}</Text>}
                description={<Text color="secondary">{society.collects}</Text>}
                endContent={
                  <Badge
                    label={copy.t(membershipKeys[society.membershipStatus ?? ''] ?? 'membership.unlinked')}
                    variant={society.membershipStatus === 'verified' ? 'success' : 'neutral'}
                  />
                }
              />
            ))
          )}
        </List>
      </VStack>

      <Card padding={6} variant="muted">
        <HStack gap={6} wrap="wrap" hAlign="between" vAlign="center">
          <VStack gap={2} hAlign="start" maxWidth={560}>
            <Text type="label" color="accent">{copy.t('home.earningsLabel')}</Text>
            <Text size="lg" weight="semibold">{copy.t('home.earningsTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('home.earningsBody')}</Text>
          </VStack>
          <Button label={copy.t('home.viewEstimate')} href={memberPaths.earnings} />
        </HStack>
      </Card>

      <Text color="secondary" type="label">{copy.t('home.privacyLine')}</Text>
    </MemberPage>
  );
}
