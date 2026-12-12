import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Text} from '@astryxdesign/core/Text';
import {useCallback, useEffect, useState} from 'react';
import {ApiError} from '../i18n/api-error';
import {useCopy} from '../i18n/provider';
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

// Only the proposer can load the pack status; for everyone else the endpoint
// answers 401/403 and this block renders nothing.
export default function ProposalPack({proposalId}: {proposalId: string}) {
  const copy = useCopy();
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
        throw new ApiError((data as {message?: string} | null)?.message ?? copy.t('pack.downloadError'), response.status, (data as {code?: string} | null)?.code);
      }
      const blob = await response.blob();
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `pack.${format === 'zip' ? 'zip' : 'pdf'}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(copy.errorText(cause));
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
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setNotice(copy.t('pack.preparedNotice'));
      await load();
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  if (!status) return null;

  const {threshold, backers} = status;
  const isReady = status.readiness === 'ready';
  const thresholdLabel = isReady
    ? copy.t('pack.readyTitle')
    : threshold.state === 'confirmed'
      ? copy.t('pack.notReadyTitle')
      : copy.t('pack.notReadyTitle');

  return (
    <Card padding={6}>
      <VStack gap={4} hAlign="start" width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text type="label" color="accent">{copy.t('pack.title')}</Text>
          <Badge label={thresholdLabel} variant={isReady ? 'success' : 'warning'} />
          <Badge label={copy.t('pack.version', {version: status.packVersion})} variant="neutral" />
        </HStack>

        {isReady ? (
          <Banner status="success" title={copy.t('pack.readyTitle')} description={copy.t('pack.readyBody')} />
        ) : (
          <Banner
            status="warning"
            title={copy.t('pack.notReadyTitle')}
            description={`${status.previewReasons.join(' ')} ${copy.t('pack.notReadyBody')}`}
          />
        )}
        {error && <Banner status="error" title={error} role="alert" />}
        {notice && <Banner status="success" title={notice} role="status" />}

        {threshold.state === 'confirmed' && threshold.value !== null ? (
          <ProgressBar
            label={copy.t('pack.progress')}
            value={Math.min(backers.total, threshold.value)}
            max={threshold.value}
            hasValueLabel
            formatValueLabel={(value, max) => copy.t('pack.progressValue', {backers: backers.total, max})}
            variant={isReady ? 'success' : 'accent'}
          />
        ) : (
          <Text as="p" color="secondary">{copy.t('pack.thresholdUnknown', {backers: backers.total})}</Text>
        )}
        {threshold.state === 'confirmed' && threshold.citation && (
          <Text as="p" type="label" color="secondary">
            {copy.t('pack.citation', {
              document: threshold.citation.document,
              page: threshold.citation.page,
              quote: threshold.citation.quote,
            })}
          </Text>
        )}
        {threshold.state === 'unverified' && threshold.reason && (
          <Text as="p" type="label" color="secondary">
            {copy.t('pack.unverified', {reason: threshold.reason, value: threshold.value ?? ''})}
          </Text>
        )}
        {threshold.state === 'unknown' && threshold.reason && (
          <Text as="p" type="label" color="secondary">{threshold.reason}</Text>
        )}
        <Text as="p" type="label" color="secondary">
          {copy.t('pack.namedCount', {named: backers.named, anonymous: backers.anonymous})}
        </Text>

        <VStack gap={2} hAlign="start" width="100%">
          <Text type="label" color="accent">{copy.t('pack.checklistTitle')}</Text>
          <VStack gap={3} hAlign="start" width="100%">
            {status.checklist.map(entry => (
              <VStack key={entry.item} gap={0.5} hAlign="start" width="100%">
                <Text as="p" weight="medium">{entry.item}</Text>
                <Text as="p" type="label" color="secondary">
                  {`${copy.t(entry.required ? 'pack.required' : 'pack.optional')}${entry.confirmed ? '' : copy.t('pack.unconfirmed')}`}
                </Text>
              </VStack>
            ))}
          </VStack>
        </VStack>

        <VStack gap={1} hAlign="start">
          <Text type="label" color="accent">{copy.t('pack.deadlineTitle')}</Text>
          <Text as="p">{status.deadlineNote}</Text>
          {status.deadline && (
            <Text as="p" color="secondary">
              {copy.t('pack.deadline', {
                assembly: status.deadline.assemblyTitle,
                date: copy.date(status.deadline.proposalDeadline),
                sample: status.deadline.isSample ? copy.t('pack.deadlineSample') : '',
              })}
            </Text>
          )}
        </VStack>

        {isReady && (
          <VStack gap={1} hAlign="start" width="100%">
            <Text type="label" color="accent">{copy.t('pack.sendTitle')}</Text>
            <Text as="p">{copy.t('pack.step1')}</Text>
            <Text as="p">{copy.t('pack.step2')}</Text>
            <Text as="p">{copy.t('pack.step3')}</Text>
            <Text as="p">{copy.t('pack.step4')}</Text>
          </VStack>
        )}

        {status.lastPrepared && (
          <Text as="p" color="secondary">
            {copy.t('pack.lastPrepared', {
              date: copy.date(status.lastPrepared.preparedAt),
              version: status.lastPrepared.packVersion,
              backers: status.lastPrepared.backersTotal,
              named: status.lastPrepared.namedCount,
            })}
          </Text>
        )}

        <HStack gap={2} wrap="wrap">
          <Button
            label={copy.t('pack.download')}
            variant="primary"
            isDisabled={isBusy || !isReady}
            onClick={() => void download('zip')}
          />
          <Button
            label={copy.t('pack.cover')}
            variant="secondary"
            isDisabled={isBusy || !isReady}
            onClick={() => void download('cover')}
          />
          <Button
            label={copy.t('pack.markPrepared')}
            variant="secondary"
            isDisabled={isBusy || !isReady}
            onClick={() => void markPrepared()}
          />
        </HStack>
        {!isReady && (
          <Text as="p" type="label" color="secondary">{copy.t('pack.disabledNote')}</Text>
        )}
        <Text type="label" color="secondary">{copy.t('pack.originalLanguageNote')}</Text>
      </VStack>
    </Card>
  );
}
