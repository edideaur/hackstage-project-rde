import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useState} from 'react';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';

// Small blocks used on the public proposal page: the action the proposer requests,
// and a report button so members can flag inaccurate or abusive wording.

export function RequestedAction({text}: {text?: string | null}) {
  if (!text) return null;
  return (
    <VStack gap={2} hAlign="start">
      <Text type="label" color="accent">Ce se cere</Text>
      <Text as="p">{text}</Text>
    </VStack>
  );
}

export function ReportProposal({proposalId}: {proposalId: string}) {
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
      if (!response.ok) throw new Error(data.message ?? 'Raportarea nu a putut fi trimisă.');
      setDone(data.message ?? 'Raportarea a fost trimisă.');
      setIsOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Raportarea nu a putut fi trimisă.');
    } finally {
      setIsBusy(false);
    }
  }

  if (done) return <Banner status="success" title={done} />;

  if (!isSignedIn) {
    return (
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="label" color="secondary">Ceva nu este corect în această propunere?</Text>
        <Button label="Intră în cont ca să raportezi" size="sm" variant="secondary" href={memberPaths.join} />
      </HStack>
    );
  }

  if (!isOpen) {
    return <Button label="Raportează propunerea" size="sm" variant="secondary" onClick={() => setIsOpen(true)} />;
  }

  return (
    <VStack gap={3} hAlign="start" width="100%" maxWidth={560}>
      {error && <Banner status="error" title={error} />}
      <TextArea width="100%"
        label="Ce este inexact sau abuziv?"
        description="Descrie pe scurt problema. Echipa Quorum verifică acuratețea și tonul formulării."
        value={reason}
        onChange={setReason}
        rows={3}
        maxLength={500}
      />
      <HStack gap={2}>
        <Button label="Trimite raportarea" variant="primary" size="sm" isDisabled={isBusy} onClick={() => void send()} />
        <Button label="Renunță" size="sm" variant="secondary" onClick={() => setIsOpen(false)} />
      </HStack>
    </VStack>
  );
}
