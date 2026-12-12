import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {assembliesPath, societiesPath} from '../../quorum/navigation';
import {useMemberSession} from '../session';
import {MemberPage, MetaRow} from '../ui';

type Assembly = {
  id: string;
  society: {id: string; name: string};
  title: string;
  date: string;
  place: string;
  proxyDeadline: string | null;
  proposalDeadline: string | null;
  status: string;
  isSample: boolean;
  agendaCount: number;
};

function formatDateTime(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function statusBadge(status: string) {
  if (status === 'today') return {label: 'Astăzi', variant: 'warning' as const};
  if (status === 'past') return {label: 'Încheiată', variant: 'neutral' as const};
  if (status === 'cancelled') return {label: 'Anulată', variant: 'error' as const};
  return {label: 'Urmează', variant: 'info' as const};
}

export default function AssembliesPage() {
  const {memberships, isSignedIn} = useMemberSession();
  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/assemblies', {credentials: 'same-origin'})
      .then(response => response.json())
      .then((data: {assemblies?: Assembly[]}) => {
        if (active) setAssemblies(data.assemblies ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasSocieties = memberships.length > 0;
  const visible = isSignedIn && onlyMine && hasSocieties
    ? assemblies.filter(assembly => memberships.some(item => item.societyId === assembly.society.id))
    : assemblies;

  return (
    <MemberPage
      eyebrow="Calendarul adunărilor"
      title="Următoarea șansă să contezi."
      description="Date, loc, ordinea de zi și termenele pentru procuri și propuneri. Totul într-un singur loc, cu documentul oficial la un tap.">
      {isSignedIn && hasSocieties && (
        <CheckboxInput
          label="Arată doar adunările societăților mele"
          value={onlyMine}
          onChange={setOnlyMine}
        />
      )}

      {isLoading ? (
        <Text color="secondary" role="status">Se încarcă adunările…</Text>
      ) : visible.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon="calendar"
          title="Nicio adunare publicată"
          description="Când o societate publică o convocare, o vei vedea aici cu agenda explicată și termenele."
          actions={<Button label="Vezi societățile" href={societiesPath} />}
        />
      ) : (
        <VStack gap={5} width="100%">
          {visible.map(assembly => {
            const badge = statusBadge(assembly.status);
            return (
              <Card key={assembly.id} padding={6}>
                <VStack gap={4} hAlign="start" width="100%">
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Badge label={badge.label} variant={badge.variant} />
                    {assembly.isSample && <Badge label="Demonstrativ" variant="warning" />}
                    <Text type="label" color="accent">{assembly.society.name} · Adunare generală</Text>
                  </HStack>
                  <VStack gap={1} hAlign="start">
                    <Text size="xl" weight="semibold">{assembly.title}</Text>
                    <Text as="p" color="secondary">
                      {formatDateTime(assembly.date)} · {assembly.place}
                    </Text>
                  </VStack>
                  <MetaRow items={[
                    {label: 'Puncte pe agendă', value: String(assembly.agendaCount)},
                    {label: 'Termen procuri', value: formatDate(assembly.proxyDeadline)},
                    {label: 'Termen propuneri', value: formatDate(assembly.proposalDeadline)},
                  ]} />
                  <HStack gap={2} wrap="wrap">
                    <Button
                      label="Deschide agenda explicată"
                      variant="primary"
                      href={`${assembliesPath}/${assembly.id}`}
                    />
                  </HStack>
                </VStack>
              </Card>
            );
          })}
        </VStack>
      )}

      <Text color="secondary" type="label">
        Datele marcate „Demonstrativ” nu reprezintă o convocare oficială. Verifică întotdeauna documentul societății înainte să faci un drum.
      </Text>
    </MemberPage>
  );
}
