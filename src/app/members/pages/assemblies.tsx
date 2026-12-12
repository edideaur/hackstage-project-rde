import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {assembliesPath, societiesPath} from '../../quorum/navigation';
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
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

function statusBadge(copy: ReturnType<typeof useCopy>, status: string): {label: string; variant: 'warning' | 'neutral' | 'error' | 'info'} {
  const key: MessageKey = status === 'today'
    ? 'assemblies.statusToday'
    : status === 'past'
      ? 'assemblies.statusPast'
      : status === 'cancelled'
        ? 'assemblies.statusCancelled'
        : 'assemblies.statusUpcoming';
  const variant = status === 'today'
    ? 'warning'
    : status === 'past'
      ? 'neutral'
      : status === 'cancelled'
        ? 'error'
        : 'info';
  return {label: copy.t(key), variant};
}

export default function AssembliesPage() {
  const copy = useCopy();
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
      eyebrow={copy.t('assemblies.eyebrow')}
      title={copy.t('assemblies.title')}
      description={copy.t('assemblies.description')}>
      {isSignedIn && hasSocieties && (
        <CheckboxInput
          label={copy.t('assemblies.onlyMine')}
          value={onlyMine}
          onChange={setOnlyMine}
        />
      )}

      {isLoading ? (
        <Text color="secondary" role="status">{copy.t('assemblies.loading')}</Text>
      ) : visible.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon="calendar"
          title={copy.t('assemblies.emptyTitle')}
          description={copy.t('assemblies.emptyBody')}
          actions={<Button label={copy.t('home.viewSocieties')} href={societiesPath} />}
        />
      ) : (
        <VStack gap={5} width="100%">
          {visible.map(assembly => {
            const badge = statusBadge(copy, assembly.status);
            return (
              <Card key={assembly.id} padding={6}>
                <VStack gap={4} hAlign="start" width="100%">
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Badge label={badge.label} variant={badge.variant} />
                    {assembly.isSample && <Badge label={copy.t('common.sample')} variant="warning" />}
                    <Text type="label" color="accent">
                      {copy.t('assemblies.generalAssembly', {society: assembly.society.name})}
                    </Text>
                  </HStack>
                  <VStack gap={1} hAlign="start">
                    <Text size="xl" weight="semibold">{assembly.title}</Text>
                    <Text as="p" color="secondary">
                      {copy.dateTime(assembly.date)} · {assembly.place}
                    </Text>
                  </VStack>
                  <MetaRow items={[
                    {label: copy.t('assemblies.agendaItems'), value: String(assembly.agendaCount)},
                    {label: copy.t('assemblies.proxyDeadline'), value: copy.date(assembly.proxyDeadline)},
                    {label: copy.t('assemblies.proposalDeadline'), value: copy.date(assembly.proposalDeadline)},
                  ]} />
                  <HStack gap={2} wrap="wrap">
                    <Button
                      label={copy.t('assemblies.openAgenda')}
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

      <Text color="secondary" type="label">{copy.t('assemblies.sampleNote')}</Text>
    </MemberPage>
  );
}
