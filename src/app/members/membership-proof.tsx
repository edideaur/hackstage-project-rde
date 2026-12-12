import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {memberPaths} from './navigation';
import {useMemberSession} from './session';

// Membership verification status and proof upload for one society (EDI-48).
// Shown on the societies and account pages; reads the member's own membership only.

const maxBytes = 5 * 1024 * 1024;

export const membershipBadge: Record<string, {label: string; variant: 'success' | 'warning' | 'error' | 'neutral'}> = {
  verified: {label: 'Verificat', variant: 'success'},
  pending: {label: 'În verificare', variant: 'warning'},
  rejected: {label: 'Respins', variant: 'error'},
  claimed: {label: 'Declarat', variant: 'neutral'},
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(value));
}

export function MembershipStatus({societyId, societyName}: {societyId: string; societyName: string}) {
  const {memberships, refresh} = useMemberSession();
  const membership = memberships.find(item => item.societyId === societyId);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  if (!membership) {
    return <Badge label="Neconectată" variant="neutral" />;
  }

  const badge = membershipBadge[membership.status] ?? membershipBadge.claimed;
  const canUpload = membership.status !== 'verified';

  async function upload() {
    if (!file) return;
    setError('');
    if (file.size > maxBytes) {
      setError('Fișierul depășește 5 MB. Redu dimensiunea sau fotografiază din nou la o rezoluție mai mică.');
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
      const data = await response.json().catch(() => null) as {message?: string} | null;
      if (!response.ok) throw new Error(data?.message ?? 'Nu am putut trimite fișierul. Încearcă din nou.');
      setFile(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut trimite fișierul. Încearcă din nou.');
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <VStack gap={3} hAlign="start" width="100%">
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Badge label={badge.label} variant={badge.variant} />
        {membership.memberNumber && <Text type="label" color="secondary">Nr. membru {membership.memberNumber}</Text>}
      </HStack>

      {membership.status === 'verified' && (
        <Text type="label" color="secondary">
          Apartenența la {societyName} este verificată{membership.verifiedAt ? ` din ${formatDate(membership.verifiedAt)}` : ''}.
        </Text>
      )}

      {membership.status === 'pending' && (
        <Text type="label" color="secondary">
          Am primit dovada pentru {societyName}. Echipa Quorum o verifică. Până atunci o poți înlocui cu alt fișier.
        </Text>
      )}

      {membership.status === 'rejected' && (
        <Banner
          status="error"
          title="Dovada nu a fost acceptată"
          description={membership.rejectionReason
            ? `${membership.rejectionReason} Încarcă mai jos un fișier nou.`
            : 'Încarcă mai jos un fișier nou.'}
        />
      )}

      {membership.status === 'claimed' && (
        <Text type="label" color="secondary">
          Ai declarat că faci parte din {societyName}, dar încă nu am verificat asta.
        </Text>
      )}

      {canUpload && (
        <VStack gap={2} hAlign="start" width="100%">
          <FileInput
            label={membership.status === 'pending' ? 'Înlocuiește dovada' : 'Încarcă dovada de membru'}
            description="Un extras sau o adeverință de la societate (PDF), ori o fotografie clară a cardului de membru (JPEG sau PNG). Trebuie să se vadă numele tău și societatea. Maximum 5 MB."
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
          <Text type="label" color="secondary">
            Acoperă datele care nu țin de apartenență (de exemplu IBAN-ul). Fișierul este văzut doar de echipa Quorum,
            nu este public și se șterge la 30 de zile după verificare.
          </Text>
          <Button label="Cum folosim dovada" size="sm" href={memberPaths.privacy} />
          <Button
            label={isBusy ? 'Se trimite…' : 'Trimite dovada'}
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
