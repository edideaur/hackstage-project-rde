import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {ApiError} from '../i18n/api-error';
import type {MessageKey} from '../i18n/messages/ro';
import {useCopy} from '../i18n/provider';
import {memberPaths} from './navigation';
import {useMemberSession} from './session';

// Membership verification status and proof upload for one society (EDI-48).
// Shown on the societies and account pages; reads the member's own membership only.

const maxBytes = 5 * 1024 * 1024;

const membershipBadgeKeys: Record<string, {label: MessageKey; variant: 'success' | 'warning' | 'error' | 'neutral'}> = {
  verified: {label: 'membership.badgeVerified', variant: 'success'},
  pending: {label: 'membership.pending', variant: 'warning'},
  rejected: {label: 'membership.badgeRejected', variant: 'error'},
  claimed: {label: 'membership.badgeClaimed', variant: 'neutral'},
};

export function MembershipStatus({societyId, societyName}: {societyId: string; societyName: string}) {
  const copy = useCopy();
  const {memberships, refresh} = useMemberSession();
  const membership = memberships.find(item => item.societyId === societyId);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  if (!membership) {
    return <Badge label={copy.t('membership.unlinked')} variant="neutral" />;
  }

  const badge = membershipBadgeKeys[membership.status] ?? membershipBadgeKeys.claimed;
  const canUpload = membership.status !== 'verified';

  async function upload() {
    if (!file) return;
    setError('');
    if (file.size > maxBytes) {
      setError(copy.t('membership.tooLarge'));
      return;
    }
    setIsBusy(true);
    try {
      const form = new FormData();
      form.set('society_id', societyId);
      form.set('file', file);
      const response = await fetch('/api/member/membership-proof', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      const data = await response.json().catch(() => null) as {message?: string; code?: string} | null;
      if (!response.ok) throw new ApiError(data?.message ?? 'Something went wrong. Try again.', response.status, data?.code);
      setFile(null);
      await refresh();
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <VStack gap={3} hAlign="start" width="100%">
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Badge label={copy.t(badge.label)} variant={badge.variant} />
        {membership.memberNumber && (
          <Text type="label" color="secondary">
            {copy.t('membership.memberNumber', {number: membership.memberNumber})}
          </Text>
        )}
      </HStack>

      {membership.status === 'verified' && (
        <Text type="label" color="secondary">
          {copy.t('membership.verifiedText', {
            society: societyName,
            date: membership.verifiedAt
              ? copy.t('membership.verifiedDate', {date: copy.date(membership.verifiedAt)})
              : '',
          })}
        </Text>
      )}

      {membership.status === 'pending' && (
        <Text type="label" color="secondary">
          {copy.t('membership.pendingText', {society: societyName})}
        </Text>
      )}

      {membership.status === 'rejected' && (
        <Banner
          status="error"
          title={copy.t('membership.rejectedTitle')}
          description={membership.rejectionReason
            ? copy.t('membership.rejectedReason', {reason: membership.rejectionReason})
            : copy.t('membership.rejectedFallback')}
        />
      )}

      {membership.status === 'claimed' && (
        <Text type="label" color="secondary">
          {copy.t('membership.claimedText', {society: societyName})}
        </Text>
      )}

      {canUpload && (
        <VStack gap={2} hAlign="start" width="100%">
          <FileInput
            label={copy.t(membership.status === 'pending' ? 'membership.replaceProof' : 'membership.uploadProof')}
            description={copy.t('membership.proofDescription')}
            accept="application/pdf,image/jpeg,image/png"
            maxSize={maxBytes}
            value={file}
            onChange={files => {
              setError('');
              setFile(Array.isArray(files) ? files[0] ?? null : files);
            }}
            status={error ? {type: 'error', message: error} : undefined}
            isDisabled={isBusy}
            width="100%"
          />
          <Text type="label" color="secondary">{copy.t('membership.proofPrivacy')}</Text>
          <Button label={copy.t('membership.proofPrivacyLink')} size="sm" href={memberPaths.privacy} />
          <Button
            label={copy.t(isBusy ? 'membership.sendingProof' : 'membership.sendProof')}
            variant="primary"
            size="sm"
            isDisabled={!file || isBusy}
            onClick={() => void upload()}
          />
        </VStack>
      )}
    </VStack>
  );
}
