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
import {ApiError} from '../../i18n/api-error';
import type {MessageKey} from '../../i18n/messages/ro';
import {useCopy} from '../../i18n/provider';
import {memberPaths, proposalPath} from '../navigation';
import ProposalPack from '../proposal-pack';
import {useMemberSession} from '../session';
import {ShareMenu} from '../share';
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

const statusKeys: Record<string, MessageKey> = {
  open: 'proposals.statusOpen',
  closed: 'proposals.statusClosed',
  rejected: 'proposals.statusRejected',
  draft: 'proposals.statusDraft',
};

export default function ProposalDetailPage({id}: {id: string}) {
  const copy = useCopy();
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
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setProposal(data.proposal as Proposal);
      setNamed(data.proposal.myNamed === true);
      setError('');
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsLoading(false);
    }
  }, [copy, id]);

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
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setNotice(copy.t('proposal.backedNotice'));
      await load();
    } catch (cause) {
      setError(copy.errorText(cause));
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
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setNotice(copy.t('proposal.withdrawnNotice'));
      await load();
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  async function changeNamed(value: boolean) {
    setNamed(value);
    if (proposal?.myBacking) await back(value);
  }

  if (isLoading) {
    return (
      <MemberPage eyebrow={copy.t('proposal.loadingEyebrow')} title={copy.t('proposal.loadingTitle')} description="">
        <Text color="secondary" role="status">{copy.t('proposal.loadingBody')}</Text>
      </MemberPage>
    );
  }

  if (!proposal) {
    return (
      <MemberPage
        eyebrow={copy.t('proposal.loadingEyebrow')}
        title={copy.t('proposal.notFoundTitle')}
        backHref={proposalsPath}
        backLabel={copy.t('proposal.allProposals')}>
        <EmptyState
          headingLevel={2}
          icon="check"
          title={copy.t('proposal.notFoundPage')}
          description={error || copy.t('proposal.notFoundBody')}
          actions={<Button label={copy.t('proposal.viewProposals')} href={proposalsPath} />}
        />
      </MemberPage>
    );
  }

  const isOpen = proposal.status === 'open';
  const isBacked = proposal.myBacking === true;

  return (
    <MemberPage
      eyebrow={copy.t('proposal.eyebrow', {society: proposal.society.name})}
      title={proposal.title}
      description={proposal.summary}
      backHref={proposalsPath}
      backLabel={copy.t('proposal.allProposals')}
      actions={
        <ShareMenu
          kind="proposal"
          title={proposal.title}
          society={proposal.society.name}
          path={proposalPath(proposal.id)}
        />
      }>
      {proposal.isSample && (
        <Banner status="info" title={copy.t('proposal.sampleTitle')} description={copy.t('proposal.sampleBody')} />
      )}
      {error && <Banner status="error" title={error} role="alert" />}
      {notice && <Banner status="success" title={notice} role="status" />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%">
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Badge
              label={statusKeys[proposal.status] ? copy.t(statusKeys[proposal.status]) : proposal.status}
              variant={isOpen ? 'info' : 'neutral'}
            />
            <Badge label={proposal.society.name} variant="neutral" />
            {proposal.isSample && <Badge label={copy.t('common.sample')} variant="warning" />}
            <Text type="label" color="secondary">
              {copy.t('proposal.proposedBy', {name: proposal.proposerName})}
            </Text>
          </HStack>

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">{copy.t('proposal.why')}</Text>
            <Text as="p">{proposal.rationale}</Text>
          </VStack>

          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">{copy.t('proposal.sources')}</Text>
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
              <Text color="secondary">{copy.t('proposal.noSources')}</Text>
            )}
          </VStack>

          <RequestedAction text={proposal.requestedAction} />

          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{proposal.backers}</Text>
              <Text type="label" color="secondary">{copy.t('proposal.backers')}</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">{proposal.threshold ?? '?'}</Text>
              <Text type="label" color="secondary">
                {copy.t(proposal.isSample ? 'proposal.sampleThreshold' : 'proposal.statutoryThreshold')}
              </Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="lg" weight="semibold">{copy.date(proposal.createdAt)}</Text>
              <Text type="label" color="secondary">{copy.t('proposal.published')}</Text>
            </VStack>
          </HStack>
          {proposal.thresholdNote && <Text type="label" color="secondary">{proposal.thresholdNote}</Text>}
          <Text as="p" color="secondary">
            {proposal.threshold
              ? copy.t('proposal.thresholdBody', {count: proposal.threshold})
              : copy.t('proposal.noThresholdBody')}
          </Text>

          {isOpen && (
            isSignedIn ? (
              <VStack gap={3} hAlign="start" width="100%">
                <CheckboxInput
                  label={copy.t('proposal.namedLabel')}
                  description={copy.t('proposal.namedDescription')}
                  value={named}
                  onChange={next => void changeNamed(next)}
                />
                <HStack gap={2} wrap="wrap">
                  {isBacked ? (
                    <Button
                      label={copy.t('proposal.withdraw')}
                      variant="secondary"
                      isDisabled={isBusy}
                      onClick={() => void withdraw()}
                    />
                  ) : (
                    <Button
                      label={copy.t('proposal.back')}
                      variant="primary"
                      isDisabled={isBusy}
                      onClick={() => void back(named)}
                    />
                  )}
                  <Text type="label" color="secondary">
                    {member?.name
                      ? copy.t('proposal.supportingAs', {name: member.name})
                      : copy.t('proposal.supportingAccount')}
                  </Text>
                </HStack>
                <Button label={copy.t('proposal.backingPrivacyLink')} size="sm" href={memberPaths.privacy} />
              </VStack>
            ) : (
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Text color="secondary">{copy.t('proposal.signInToBack')}</Text>
                <Button label={copy.t('common.signIn')} size="sm" href={memberPaths.join} />
              </HStack>
            )
          )}

          <VStack gap={2} hAlign="start" width="100%">
            <Text type="label" color="accent">{copy.t('proposal.namedBackers')}</Text>
            {proposal.namedBackers.length > 0 ? (
              <List hasDividers>
                {proposal.namedBackers.map(name => (
                  <ListItem key={name} label={<Text weight="medium">{name}</Text>} />
                ))}
              </List>
            ) : (
              <Text color="secondary">{copy.t('proposal.noNamedBackers')}</Text>
            )}
          </VStack>

          <ReportProposal proposalId={proposal.id} />

          <Text type="label" color="secondary">{copy.t('proposal.disclaimer')}</Text>
        </VStack>
      </Card>
      <ProposalPack proposalId={id} />
    </MemberPage>
  );
}
