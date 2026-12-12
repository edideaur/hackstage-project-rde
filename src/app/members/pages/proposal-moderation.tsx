import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useState} from 'react';
import {ApiError} from '../../i18n/api-error';
import {useCopy} from '../../i18n/provider';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';

// Small blocks used on the public proposal page: the action the proposer requests,
// and a report button so members can flag inaccurate or abusive wording.

export function RequestedAction({text}: {text?: string | null}) {
  const copy = useCopy();
  if (!text) return null;
  return (
    <VStack gap={2} hAlign="start">
      <Text type="label" color="accent">{copy.t('moderation.requestedAction')}</Text>
      <Text as="p">{text}</Text>
    </VStack>
  );
}

export function ReportProposal({proposalId}: {proposalId: string}) {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function send() {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch('/api/proposals/report', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({proposalId, reason}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setDone(copy.t('moderation.sent'));
      setIsOpen(false);
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  if (done) return <Banner status="success" title={done} />;

  if (!isSignedIn) {
    return (
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="label" color="secondary">{copy.t('moderation.reportQuestion')}</Text>
        <Button label={copy.t('moderation.reportSignIn')} size="sm" variant="secondary" href={memberPaths.join} />
      </HStack>
    );
  }

  if (!isOpen) {
    return <Button label={copy.t('moderation.reportButton')} size="sm" variant="secondary" onClick={() => setIsOpen(true)} />;
  }

  return (
    <VStack gap={3} hAlign="start" width="100%" maxWidth={560}>
      {error && <Banner status="error" title={error} />}
      <TextArea
        width="100%"
        label={copy.t('moderation.reportLabel')}
        description={copy.t('moderation.reportDescription')}
        value={reason}
        onChange={setReason}
        rows={3}
        maxLength={500}
      />
      <HStack gap={2}>
        <Button label={copy.t('moderation.send')} variant="primary" size="sm" isDisabled={isBusy} onClick={() => void send()} />
        <Button label={copy.t('moderation.cancel')} size="sm" variant="secondary" onClick={() => setIsOpen(false)} />
      </HStack>
    </VStack>
  );
}
