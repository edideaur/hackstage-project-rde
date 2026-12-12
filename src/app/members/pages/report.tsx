import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {type Copy, useCopy} from '../../i18n/provider';
import {MemberPage} from '../ui';

type ReportCounts = {
  informed: number | null;
  intentions: number | null;
  proxies: number | null;
  proposalBackers: number | null;
};

type ReportAssembly = {
  id: string;
  society: {id: string; name: string};
  title: string;
  date: string | null;
  status: string;
  isSample: boolean;
  agendaItemCount: number;
  counts: ReportCounts;
  previous: {
    id: string;
    title: string;
    date: string | null;
    counts: ReportCounts;
  } | null;
};

type ReportPayload = {
  generatedAt: string;
  suppression: {minimum: number; note: string};
  assemblies: ReportAssembly[];
};

const countKeys: Array<{key: keyof ReportCounts; label: 'report.informed' | 'report.intentions' | 'report.proxies' | 'report.backers'}> = [
  {key: 'informed', label: 'report.informed'},
  {key: 'intentions', label: 'report.intentions'},
  {key: 'proxies', label: 'report.proxies'},
  {key: 'proposalBackers', label: 'report.backers'},
];

function statusLabel(copy: Copy, status: string) {
  if (status === 'today') return {label: copy.t('report.statusToday'), variant: 'warning' as const};
  if (status === 'past') return {label: copy.t('report.statusPast'), variant: 'neutral' as const};
  return {label: copy.t('report.statusUpcoming'), variant: 'info' as const};
}

function comparisonText(copy: Copy, assembly: ReportAssembly) {
  const previous = assembly.previous;
  if (!previous) return copy.t('report.comparisonNone');
  const parts = countKeys.map(({key, label}) => {
    const current = assembly.counts[key];
    const before = previous.counts[key];
    if (current === null || before === null) return copy.t('report.comparisonInsufficient', {label: copy.t(label)});
    const difference = current - before;
    if (difference === 0) return copy.t('report.comparisonSame', {label: copy.t(label)});
    return copy.t('report.comparisonDiff', {
      label: copy.t(label),
      difference: `${difference > 0 ? '+' : ''}${difference}`,
    });
  });
  return copy.t('report.comparisonText', {
    title: previous.title,
    date: copy.date(previous.date),
    parts: parts.join(' · '),
  });
}

function Metric({label, value}: {label: string; value: number | null}) {
  const copy = useCopy();
  return (
    <Card padding={4} variant="muted">
      <VStack gap={0.5} hAlign="start">
        <Text
          size="xl"
          weight="semibold"
          color={value === null ? 'secondary' : 'primary'}
          hasTabularNumbers>
          {value === null ? copy.t('report.suppressed') : value}
        </Text>
        <Text type="label" color="secondary">{label}</Text>
      </VStack>
    </Card>
  );
}

export default function ReportPage() {
  const copy = useCopy();
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/report', {cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(copy.t('report.loadError'));
        return data as ReportPayload;
      })
      .then(data => {
        if (active) setReport(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : copy.t('report.loadError'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy]);

  return (
    <MemberPage
      eyebrow={copy.t('report.eyebrow')}
      title={copy.t('report.title')}
      description={copy.t('report.description')}>
      <Banner status="info" title={copy.t('report.bannerTitle')} description={copy.t('report.bannerBody')} />
      {error && <Banner status="error" title={error} />}

      {isLoading ? (
        <Text color="secondary">{copy.t('report.calculating')}</Text>
      ) : report && report.assemblies.length > 0 ? (
        <Grid columns={{minWidth: 240, max: 3, repeat: 'fit'}} gap={4} width="100%">
          {report.assemblies.map(assembly => {
            const status = statusLabel(copy, assembly.status);
            return (
              <VStack key={assembly.id} gap={3} hAlign="start" width="100%">
                <Card padding={5} width="100%">
                  <VStack gap={2} hAlign="start" width="100%">
                    <HStack gap={2} wrap="wrap" vAlign="center">
                      <Badge label={assembly.society.name} variant="neutral" />
                      <Badge label={status.label} variant={status.variant} />
                      {assembly.isSample && <Badge label={copy.t('common.sample')} variant="warning" />}
                    </HStack>
                    <Text size="lg" weight="semibold">{assembly.title}</Text>
                    <Text type="label" color="secondary">
                      {copy.date(assembly.date, 'report.dateUnconfirmed')} · {assembly.agendaItemCount}{' '}
                      {copy.t(assembly.agendaItemCount === 1 ? 'report.agendaItemOne' : 'report.agendaItems')}
                    </Text>
                  </VStack>
                </Card>

                <Grid columns={{minWidth: 150, max: 4, repeat: 'fit'}} gap={2} width="100%">
                  {countKeys.map(item => (
                    <Metric key={item.key} label={copy.t(item.label)} value={assembly.counts[item.key]} />
                  ))}
                </Grid>

                <Text type="label" color="secondary">{comparisonText(copy, assembly)}</Text>
              </VStack>
            );
          })}
        </Grid>
      ) : (
        <Card padding={6}>
          <Text color="secondary">{copy.t('report.empty')}</Text>
        </Card>
      )}

      <Card padding={6}>
        <VStack gap={4} hAlign="start" width="100%" maxWidth={720}>
          <Text size="lg" weight="semibold">{copy.t('report.methodology')}</Text>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodInformed')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodInformedBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodIntentions')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodIntentionsBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodProxies')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodProxiesBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodBackers')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodBackersBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodThreshold')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodThresholdBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">{copy.t('report.methodNoIndividuals')}</Text>
            <Text as="p" color="secondary">{copy.t('report.methodNoIndividualsBody')}</Text>
          </VStack>
        </VStack>
      </Card>

      <Text type="label" color="secondary">{copy.t('report.footer')}</Text>
    </MemberPage>
  );
}
