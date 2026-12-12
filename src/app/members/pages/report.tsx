import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {type Copy, useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
import {MemberPage} from '../ui';

type ReportCountKey =
  | 'informed'
  | 'intentions'
  | 'proxies'
  | 'proxiesSent'
  | 'proxiesConfirmed'
  | 'guidesPrepared'
  | 'printedGuides'
  | 'proposalBackers';

type ReportCounts = Record<ReportCountKey, number | null>;

type ReportMetric = {key: ReportCountKey; label: string; definition: string};

type MetricComparison = {
  key: ReportCountKey;
  label: string;
  current: number | null;
  previous: number | null;
  difference: number | null;
  status: 'compared' | 'insufficient' | 'not-comparable';
  note: string | null;
};

type ReportFunnelStep = {
  key: string;
  label: string;
  count: number | null;
  definition: string;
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
  comparisons: MetricComparison[];
  comparison: {status: 'available' | 'n/a'; againstId: string | null; note: string};
};

type ReportPayload = {
  generatedAt: string;
  methodology: {
    version: string;
    publishedAt: string;
    path: string;
    collectionWindow: {from: string | null; to: string};
    exclusions: string[];
    causalLimits: string[];
  };
  suppression: {minimum: number; note: string};
  metrics: ReportMetric[];
  funnel: {note: string; steps: ReportFunnelStep[]};
  assemblies: ReportAssembly[];
};

const metricKeys: Record<string, {label: MessageKey; definition: MessageKey}> = {
  informed: {label: 'report.metricInformed', definition: 'report.metricInformedDef'},
  intentions: {label: 'report.metricIntentions', definition: 'report.metricIntentionsDef'},
  proxies: {label: 'report.metricProxies', definition: 'report.metricProxiesDef'},
  proxiesSent: {label: 'report.metricProxiesSent', definition: 'report.metricProxiesSentDef'},
  proxiesConfirmed: {label: 'report.metricProxiesConfirmed', definition: 'report.metricProxiesConfirmedDef'},
  guidesPrepared: {label: 'report.metricGuidesPrepared', definition: 'report.metricGuidesPreparedDef'},
  printedGuides: {label: 'report.metricPrintedGuides', definition: 'report.metricPrintedGuidesDef'},
  proposalBackers: {label: 'report.metricBackers', definition: 'report.metricBackersDef'},
};

const funnelKeys: Record<string, {label: MessageKey; definition: MessageKey}> = {
  home: {label: 'report.funnelHome', definition: 'report.funnelHomeDef'},
  joined: {label: 'report.funnelJoined', definition: 'report.funnelJoinedDef'},
  society: {label: 'report.funnelSociety', definition: 'report.funnelSocietyDef'},
  assembly: {label: 'report.funnelAssembly', definition: 'report.funnelAssemblyDef'},
  informed: {label: 'report.funnelInformed', definition: 'report.funnelInformedDef'},
  intention: {label: 'report.funnelIntention', definition: 'report.funnelIntentionDef'},
  guide: {label: 'report.funnelGuide', definition: 'report.funnelGuideDef'},
  backing: {label: 'report.funnelBacking', definition: 'report.funnelBackingDef'},
};

function statusLabel(copy: Copy, status: string) {
  if (status === 'today') return {label: copy.t('report.statusToday'), variant: 'warning' as const};
  if (status === 'past') return {label: copy.t('report.statusPast'), variant: 'neutral' as const};
  return {label: copy.t('report.statusUpcoming'), variant: 'info' as const};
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

function comparisonText(copy: Copy, comparison: MetricComparison) {
  const label = metricKeys[comparison.key] ? copy.t(metricKeys[comparison.key].label) : comparison.label;
  if (comparison.status === 'not-comparable') {
    return copy.t('report.comparisonNotComparable', {label});
  }
  if (comparison.status === 'insufficient') {
    return copy.t('report.comparisonInsufficientFor', {label});
  }
  if (comparison.difference === 0) return copy.t('report.comparisonSame', {label});
  return copy.t('report.comparisonDiff', {
    label,
    difference: `${(comparison.difference ?? 0) > 0 ? '+' : ''}${comparison.difference}`,
  });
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
      <Banner
        status="info"
        title={copy.t('report.bannerTitle')}
        description={report
          ? copy.t('report.bannerVersion', {
              version: report.methodology.version,
              date: copy.date(report.methodology.publishedAt),
            })
          : copy.t('report.bannerFallback')}
      />
      {error && <Banner status="error" title={error} />}

      {isLoading ? (
        <Text color="secondary">{copy.t('report.calculating')}</Text>
      ) : report ? (
        <>
          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%">
              <VStack gap={1} hAlign="start">
                <Text size="lg" weight="semibold">{copy.t('report.funnelTitle')}</Text>
                <Text as="p" color="secondary">{copy.t('report.funnelNote')}</Text>
              </VStack>
              <Grid columns={{minWidth: 170, max: 4, repeat: 'fit'}} gap={2} width="100%">
                {report.funnel.steps.map((step, index) => (
                  <Card key={step.key} padding={4} variant="muted">
                    <VStack gap={1} hAlign="start">
                      <HStack gap={2} vAlign="center">
                        <Badge label={`${index + 1}`} variant="neutral" />
                        <Text type="label" color="secondary">
                          {funnelKeys[step.key] ? copy.t(funnelKeys[step.key].label) : step.label}
                        </Text>
                      </HStack>
                      <Text
                        size="xl"
                        weight="semibold"
                        color={step.count === null ? 'secondary' : 'primary'}
                        hasTabularNumbers>
                        {step.count === null ? copy.t('report.suppressed') : step.count}
                      </Text>
                      <Text type="supporting" color="secondary">
                        {funnelKeys[step.key] ? copy.t(funnelKeys[step.key].definition) : step.definition}
                      </Text>
                    </VStack>
                  </Card>
                ))}
              </Grid>
            </VStack>
          </Card>

          {report.assemblies.length > 0 ? (
            <Grid columns={{minWidth: 260, max: 3, repeat: 'fit'}} gap={4} width="100%">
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

                    <Grid columns={{minWidth: 150, max: 3, repeat: 'fit'}} gap={2} width="100%">
                      {report.metrics.map(metric => (
                        <Metric
                          key={metric.key}
                          label={metricKeys[metric.key] ? copy.t(metricKeys[metric.key].label) : metric.label}
                          value={assembly.counts[metric.key]}
                        />
                      ))}
                    </Grid>

                    <VStack gap={1} hAlign="start">
                      <Text type="label" weight="medium">
                        {assembly.comparison.status === 'available'
                          ? copy.t('report.comparisonAvailable', {title: assembly.previous?.title ?? ''})
                          : copy.t('report.comparisonNA')}
                      </Text>
                      {assembly.comparison.status === 'available' ? (
                        <>
                          <Text type="label" color="secondary">
                            {copy.date(assembly.previous?.date ?? null)}
                          </Text>
                          {assembly.comparisons
                            .filter(item => item.status !== 'not-comparable')
                            .map(item => (
                              <Text key={item.key} type="label" color="secondary">
                                {comparisonText(copy, item)}
                              </Text>
                            ))}
                          <Text type="label" color="secondary">{assembly.comparison.note}</Text>
                        </>
                      ) : (
                        <Text type="label" color="secondary">{assembly.comparison.note}</Text>
                      )}
                    </VStack>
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
              <VStack gap={1} hAlign="start">
                <Text size="lg" weight="semibold">
                  {copy.t('report.methodologyVersion', {version: report.methodology.version})}
                </Text>
                <Text color="secondary">
                  {copy.t('report.methodologyPublished', {
                    date: copy.date(report.methodology.publishedAt),
                    source: copy.t('report.methodSource'),
                  })}
                </Text>
                <Link href={report.methodology.path}>{copy.t('report.methodSource')}</Link>
              </VStack>
              {report.metrics.map(metric => (
                <VStack key={metric.key} gap={1} hAlign="start">
                  <Text weight="medium">
                    {metricKeys[metric.key] ? copy.t(metricKeys[metric.key].label) : metric.label}
                  </Text>
                  <Text as="p" color="secondary">
                    {metricKeys[metric.key] ? copy.t(metricKeys[metric.key].definition) : metric.definition}
                  </Text>
                </VStack>
              ))}
              <VStack gap={1} hAlign="start">
                <Text weight="medium">{copy.t('report.methodThreshold')}</Text>
                <Text as="p" color="secondary">{copy.t('report.methodThresholdBody')}</Text>
              </VStack>
              <VStack gap={1} hAlign="start">
                <Text weight="medium">{copy.t('report.methodExclusions')}</Text>
                {report.methodology.exclusions.map(item => (
                  <Text key={item} as="p" color="secondary">• {item}</Text>
                ))}
              </VStack>
              <VStack gap={1} hAlign="start">
                <Text weight="medium">{copy.t('report.methodCausal')}</Text>
                {report.methodology.causalLimits.map(item => (
                  <Text key={item} as="p" color="secondary">• {item}</Text>
                ))}
              </VStack>
              <Text type="label" color="secondary">{copy.t('report.originalLanguageNote')}</Text>
            </VStack>
          </Card>

          <Text type="label" color="secondary">{copy.t('report.footer')}</Text>
        </>
      ) : null}
    </MemberPage>
  );
}
