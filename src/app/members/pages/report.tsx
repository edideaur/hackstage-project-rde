import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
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

const countLabels: Array<{key: keyof ReportCounts; label: string}> = [
  {key: 'informed', label: 'Membri informați'},
  {key: 'intentions', label: 'Intenții înregistrate'},
  {key: 'proxies', label: 'Procuri pregătite'},
  {key: 'proposalBackers', label: 'Susțineri de propuneri'},
];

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

function comparisonText(assembly: ReportAssembly) {
  const previous = assembly.previous;
  if (!previous) {
    return 'Comparația apare după ce adunarea anterioară a aceleiași societăți are date suficiente.';
  }
  const parts = countLabels.map(({key, label}) => {
    const current = assembly.counts[key];
    const before = previous.counts[key];
    if (current === null || before === null) return `${label}: date insuficiente`;
    const difference = current - before;
    if (difference === 0) return `${label}: la fel`;
    return `${label}: ${difference > 0 ? '+' : ''}${difference}`;
  });
  return `Față de „${previous.title}” (${formatDate(previous.date)}): ${parts.join(' · ')}.`;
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
      description="Numere agregate pe fiecare adunare generală. Valorile sub 3 sunt ascunse, ca nicio persoană să nu poată fi recunoscută dintr-un total.">
      <Banner
        status="info"
        title="Raport de prototip"
        description="Numerele se calculează din datele existente în Quorum. Metodologia și pragurile vor fi revizuite înainte de beta."
      />
      {error && <Banner status="error" title={error} />}

      {isLoading ? (
        <Text color="secondary">Se calculează numerele agregate…</Text>
      ) : report && report.assemblies.length > 0 ? (
        <Grid columns={{minWidth: 240, max: 3, repeat: 'fit'}} gap={4} width="100%">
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

              <Grid columns={{minWidth: 150, max: 4, repeat: 'fit'}} gap={2} width="100%">
                {countLabels.map(item => (
                  <Metric key={item.key} label={item.label} value={assembly.counts[item.key]} />
                ))}
              </Grid>

              <Text type="label" color="secondary">{comparisonText(assembly)}</Text>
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
          <Text size="lg" weight="semibold">Metodologie</Text>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Membri informați</Text>
            <Text as="p" color="secondary">
              Membri care au deschis cel puțin 2 puncte distincte din agenda publicată a adunării.
              Nu măsurăm timpul petrecut pe pagină și nu urmărim ce citești în afara acestor puncte.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Intenții înregistrate</Text>
            <Text as="p" color="secondary">
              Membri care au salvat cel puțin o intenție privată pe un punct al adunării.
              Intenția nu este un vot și nu este trimisă societății.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Procuri pregătite</Text>
            <Text as="p" color="secondary">
              Formulare de procură pregătite în Quorum pentru adunare. Quorum nu primește și nu păstrează
              procuri semnate.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Susțineri de propuneri</Text>
            <Text as="p" color="secondary">
              Membri ai societății care au susținut cel puțin o propunere deschisă.
              Susținerea este un semnal public, nu un vot oficial.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Prag de 3 și comparații</Text>
            <Text as="p" color="secondary">
              Orice număr sub 3 apare ca „prea puține date”. Comparația se face doar cu adunarea
              anterioară a aceleiași societăți, după ce există date suficiente pentru ambele.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text weight="medium">Fără date individuale</Text>
            <Text as="p" color="secondary">
              Raportul nu conține nume, numere de membru, intenții de vot sau date de contact.
              Nu publicăm tabele încrucișate pe societăți care ar putea identifica o persoană.
            </Text>
          </VStack>
        </VStack>
      </Card>

      <Text type="label" color="secondary">
        Datele se recalculează la fiecare cerere. Raportul public nu conține identificatori de membru.
      </Text>
    </MemberPage>
  );
}
