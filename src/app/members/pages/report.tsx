import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {MemberPage} from '../ui';

const methodologyPath = '/reporting-methodology.md';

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

const suppressedLabel = 'prea puține date';

function formatDate(value: string | null) {
  if (!value) return 'Data nu este confirmată';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function statusLabel(status: string) {
  if (status === 'today') return {label: 'Astăzi', variant: 'warning' as const};
  if (status === 'past') return {label: 'Încheiată', variant: 'neutral' as const};
  return {label: 'Urmează', variant: 'info' as const};
}

function Metric({label, value}: {label: string; value: number | null}) {
  return (
    <Card padding={4} variant="muted">
      <VStack gap={0.5} hAlign="start">
        <Text
          size="xl"
          weight="semibold"
          color={value === null ? 'secondary' : 'primary'}
          hasTabularNumbers>
          {value === null ? suppressedLabel : value}
        </Text>
        <Text type="label" color="secondary">{label}</Text>
      </VStack>
    </Card>
  );
}

function comparisonText(comparison: MetricComparison) {
  if (comparison.status === 'not-comparable') {
    return `${comparison.label}: nu se compară între adunări`;
  }
  if (comparison.status === 'insufficient') {
    return `${comparison.label}: date insuficiente pentru comparație`;
  }
  if (comparison.difference === 0) return `${comparison.label}: la fel`;
  return `${comparison.label}: ${(comparison.difference ?? 0) > 0 ? '+' : ''}${comparison.difference}`;
}

export default function ReportPage() {
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/report', {cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Raportul nu a putut fi încărcat.');
        return data as ReportPayload;
      })
      .then(data => {
        if (active) setReport(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Raportul nu a putut fi încărcat.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <MemberPage
      eyebrow="Transparență · Participare"
      title="Câte membre participă, fără să arătăm pe cineva."
      description="Numere agregate pe fiecare adunare și o pâlnie de activare. Valorile sub 3 sunt ascunse, ca nicio persoană să nu poată fi recunoscută dintr-un total.">
      <Banner
        status="info"
        title="Raport de prototip, cu metodologie preînregistrată"
        description={
          report
            ? `Metodologia v${report.methodology.version} a fost publicată la ${formatDate(report.methodology.publishedAt)}. Numerele includ datele demonstrative existente și sunt marcate ca atare.`
            : 'Numerele se calculează din datele existente în Quorum. Metodologia este publică înainte de prima adunare reală.'
        }
      />
      {error && <Banner status="error" title={error} />}

      {isLoading ? (
        <Text color="secondary">Se calculează numerele agregate…</Text>
      ) : report ? (
        <>
          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%">
              <VStack gap={1} hAlign="start">
                <Text size="lg" weight="semibold">Pâlnia de activare</Text>
                <Text as="p" color="secondary">{report.funnel.note}</Text>
              </VStack>
              <Grid columns={{minWidth: 170, max: 4, repeat: 'fit'}} gap={2} width="100%">
                {report.funnel.steps.map((step, index) => (
                  <Card key={step.key} padding={4} variant="muted">
                    <VStack gap={1} hAlign="start">
                      <HStack gap={2} vAlign="center">
                        <Badge label={`${index + 1}`} variant="neutral" />
                        <Text type="label" color="secondary">{step.label}</Text>
                      </HStack>
                      <Text
                        size="xl"
                        weight="semibold"
                        color={step.count === null ? 'secondary' : 'primary'}
                        hasTabularNumbers>
                        {step.count === null ? suppressedLabel : step.count}
                      </Text>
                      <Text type="supporting" color="secondary">{step.definition}</Text>
                    </VStack>
                  </Card>
                ))}
              </Grid>
            </VStack>
          </Card>

          {report.assemblies.length > 0 ? (
            <Grid columns={{minWidth: 260, max: 3, repeat: 'fit'}} gap={4} width="100%">
              {report.assemblies.map(assembly => (
                <VStack key={assembly.id} gap={3} hAlign="start" width="100%">
                  <Card padding={5} width="100%">
                    <VStack gap={2} hAlign="start" width="100%">
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        <Badge label={assembly.society.name} variant="neutral" />
                        <Badge label={statusLabel(assembly.status).label} variant={statusLabel(assembly.status).variant} />
                        {assembly.isSample && <Badge label="Demonstrativ" variant="warning" />}
                      </HStack>
                      <Text size="lg" weight="semibold">{assembly.title}</Text>
                      <Text type="label" color="secondary">
                        {formatDate(assembly.date)} · {assembly.agendaItemCount}{' '}
                        {assembly.agendaItemCount === 1 ? 'punct de agendă' : 'puncte de agendă'}
                      </Text>
                    </VStack>
                  </Card>

                  <Grid columns={{minWidth: 150, max: 3, repeat: 'fit'}} gap={2} width="100%">
                    {report.metrics.map(metric => (
                      <Metric key={metric.key} label={metric.label} value={assembly.counts[metric.key]} />
                    ))}
                  </Grid>

                  <VStack gap={1} hAlign="start">
                    <Text type="label" weight="medium">
                      {assembly.comparison.status === 'available'
                        ? `Față de „${assembly.previous?.title ?? ''}”`
                        : 'n/a — comparație'}
                    </Text>
                    {assembly.comparison.status === 'available' ? (
                      <>
                        <Text type="label" color="secondary">{formatDate(assembly.previous?.date ?? null)}</Text>
                        {assembly.comparisons
                          .filter(item => item.status !== 'not-comparable')
                          .map(item => (
                            <Text key={item.key} type="label" color="secondary">
                              {comparisonText(item)}
                            </Text>
                          ))}
                        <Text type="label" color="secondary">{assembly.comparison.note}</Text>
                      </>
                    ) : (
                      <Text type="label" color="secondary">{assembly.comparison.note}</Text>
                    )}
                  </VStack>
                </VStack>
              ))}
            </Grid>
          ) : (
            <Card padding={6}>
              <Text color="secondary">
                Încă nu există adunări publice cu date de participare. Raportul apare după prima adunare.
              </Text>
            </Card>
          )}

          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%" maxWidth={720}>
              <VStack gap={1} hAlign="start">
                <Text size="lg" weight="semibold">Metodologie v{report.methodology.version}</Text>
                <Text color="secondary">
                  Preînregistrată la {formatDate(report.methodology.publishedAt)}. Sursa completă:{' '}
                  <Link href={report.methodology.path}>docs/reporting-methodology.md</Link>.
                </Text>
              </VStack>
              {report.metrics.map(metric => (
                <VStack key={metric.key} gap={1} hAlign="start">
                  <Text weight="medium">{metric.label}</Text>
                  <Text as="p" color="secondary">{metric.definition}</Text>
                </VStack>
              ))}
              <VStack gap={1} hAlign="start">
                <Text weight="medium">Prag de 3 și comparații</Text>
                <Text as="p" color="secondary">
                  Orice număr sub 3 apare ca „prea puține date”. Comparația se face doar cu adunarea
                  anterioară a aceleiași societăți, după ce există date suficiente pentru ambele.
                  Susținerile de propuneri se raportează la nivel de societate, nu de adunare.
                </Text>
              </VStack>
              <VStack gap={1} hAlign="start">
                <Text weight="medium">Ce nu intră în numere</Text>
                {report.methodology.exclusions.map(item => (
                  <Text key={item} as="p" color="secondary">• {item}</Text>
                ))}
              </VStack>
              <VStack gap={1} hAlign="start">
                <Text weight="medium">Ce nu putem afirma cauzal</Text>
                {report.methodology.causalLimits.map(item => (
                  <Text key={item} as="p" color="secondary">• {item}</Text>
                ))}
              </VStack>
            </VStack>
          </Card>

          <Text type="label" color="secondary">
            Datele se recalculează la fiecare cerere. Raportul public nu conține identificatori de
            membru, intenții individuale sau date de contact.
          </Text>
        </>
      ) : null}

      <Text type="label" color="secondary">
        Metodologia completă, inclusiv regulile de excludere și limitele cauzale, este în{' '}
        <Link href={methodologyPath}>docs/reporting-methodology.md</Link>.
      </Text>
    </MemberPage>
  );
}
