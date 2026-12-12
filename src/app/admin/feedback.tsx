import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Table} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';

type FeedbackAssembly = {
  id: string;
  title: string;
  date: string | null;
  status: string;
  society: {id: string; name: string};
  responses: number | null;
  averageRating: number | null;
  ratings: Record<string, number | null>;
  blockers: Array<{key: string; label: string; count: number}>;
};

type FeedbackComment = {
  id: string;
  assemblyId: string;
  assemblyTitle: string;
  submittedAt: string;
  displayName: string;
  rating: number;
  helped: string | null;
  blocker: string;
  blockerLabel: string;
  blocked: string | null;
  comment: string | null;
  isAnonymous: boolean;
};

type FeedbackPayload = {
  generatedAt: string;
  scope: {assemblyId: string | null};
  suppression: {minimum: number; note: string};
  totals: {
    responses: number | null;
    averageRating: number | null;
    ratings: Record<string, number | null>;
    blockers: Array<{key: string; label: string; count: number}>;
    assemblies: number | null;
  };
  assemblies: FeedbackAssembly[];
  comments: FeedbackComment[];
  note: string;
};

const suppressed = 'prea puține date';

function formatDate(value: string | null) {
  if (!value) return 'Data nu este confirmată';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function formatDateTime(value: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function Stat({label, value}: {label: string; value: string}) {
  return (
    <Card padding={5}>
      <VStack gap={1} hAlign="start">
        <Text type="label" color="secondary">{label}</Text>
        <Text size="3xl" weight="semibold" hasTabularNumbers>{value}</Text>
      </VStack>
    </Card>
  );
}

export default function AdminFeedback() {
  const [data, setData] = useState<FeedbackPayload | null>(null);
  const [assemblyId, setAssemblyId] = useState('');
  const [assemblyOptions, setAssemblyOptions] = useState<FeedbackAssembly[]>([]);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    const query = assemblyId ? `?assemblyId=${encodeURIComponent(assemblyId)}` : '';
    fetch(`/api/admin/feedback${query}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message ?? 'Feedbackul nu a putut fi încărcat.');
        setData(payload as FeedbackPayload);
        if (!assemblyId) setAssemblyOptions((payload as FeedbackPayload).assemblies);
        setError('');
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Feedbackul nu a putut fi încărcat.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [assemblyId]);

  const scopeQuery = assemblyId ? `?assemblyId=${encodeURIComponent(assemblyId)}` : '';
  const scopeOptions = [
    {value: '', label: 'Toate adunările cu feedback'},
    ...assemblyOptions.map(assembly => ({
      value: assembly.id,
      label: `${assembly.title} · ${formatDate(assembly.date)}`,
    })),
  ];

  const commentColumns = [
    {
      key: 'submittedAt',
      header: 'Când',
      renderCell: (item: FeedbackComment) => (
        <Text type="supporting">{formatDateTime(item.submittedAt)}</Text>
      ),
    },
    {
      key: 'assemblyTitle',
      header: 'Adunare',
      renderCell: (item: FeedbackComment) => <Text type="supporting">{item.assemblyTitle}</Text>,
    },
    {
      key: 'displayName',
      header: 'Nume',
      renderCell: (item: FeedbackComment) => (
        <Text type="supporting">{item.isAnonymous ? 'Anonim' : item.displayName}</Text>
      ),
    },
    {
      key: 'rating',
      header: 'Notă',
      renderCell: (item: FeedbackComment) => <Text>{item.rating} / 5</Text>,
    },
    {
      key: 'blocker',
      header: 'Blocaj',
      renderCell: (item: FeedbackComment) => <Text type="supporting">{item.blockerLabel}</Text>,
    },
    {
      key: 'comment',
      header: 'Comentariu',
      renderCell: (item: FeedbackComment) => (
        <VStack gap={1} hAlign="start">
          {item.comment && <Text>{item.comment}</Text>}
          {item.helped && <Text type="supporting" color="secondary">A ajutat: {item.helped}</Text>}
          {item.blocked && <Text type="supporting" color="secondary">A blocat: {item.blocked}</Text>}
          {!item.comment && !item.helped && !item.blocked && (
            <Text type="supporting" color="secondary">Doar notă, fără text.</Text>
          )}
        </VStack>
      ),
    },
  ];

  const assemblyColumns = [
    {
      key: 'title',
      header: 'Adunare',
      renderCell: (item: FeedbackAssembly) => (
        <VStack gap={0.5} hAlign="start">
          <Text>{item.title}</Text>
          <Text type="supporting" color="secondary">{item.society.name} · {formatDate(item.date)}</Text>
        </VStack>
      ),
    },
    {
      key: 'responses',
      header: 'Răspunsuri',
      renderCell: (item: FeedbackAssembly) => (
        <Text hasTabularNumbers>{item.responses ?? suppressed}</Text>
      ),
    },
    {
      key: 'averageRating',
      header: 'Medie',
      renderCell: (item: FeedbackAssembly) => (
        <Text hasTabularNumbers>
          {item.averageRating === null ? suppressed : item.averageRating.toFixed(1)}
        </Text>
      ),
    },
    {
      key: 'blockers',
      header: 'Top blocaje',
      renderCell: (item: FeedbackAssembly) => (
        <Text type="supporting">
          {item.blockers.length === 0
            ? 'Niciun blocaj peste prag'
            : item.blockers.map(blocker => `${blocker.label} (${blocker.count})`).join(' · ')}
        </Text>
      ),
    },
  ];

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Feedback după adunare.</Heading>
        <Text as="p" color="secondary">
          Sinteza răspunsurilor membrilor, ca să prioritizăm următoarea versiune. Valorile sub 3 sunt
          ascunse și aici; comentariile apar doar echipei, fără identificatori de membru.
        </Text>
      </VStack>

      <Card padding={5}>
        <HStack gap={4} wrap="wrap" hAlign="between" vAlign="end" width="100%">
          <Selector
            label="Filtru pe adunare"
            options={scopeOptions}
            value={assemblyId}
            onChange={value => setAssemblyId(value ?? '')}
            width={360}
          />
          <Button label="Descarcă CSV" href={`/api/admin/feedback.csv${scopeQuery}`} />
        </HStack>
      </Card>

      {error && <Banner status="error" title={error} />}
      {isLoading && !data && <Spinner label="Se încarcă feedbackul…" />}

      {data && (
        <>
          <Grid columns={{minWidth: 200, max: 4, repeat: 'fit'}} gap={4} width="100%">
            <Stat label="Răspunsuri" value={data.totals.responses === null ? suppressed : String(data.totals.responses)} />
            <Stat
              label="Notă medie"
              value={data.totals.averageRating === null ? suppressed : data.totals.averageRating.toFixed(1)}
            />
            <Stat
              label="Adunări cu feedback"
              value={data.totals.assemblies === null ? suppressed : String(data.totals.assemblies)}
            />
          </Grid>

          <Grid columns={{minWidth: 280, max: 2, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={5}>
              <VStack gap={3} hAlign="start" width="100%">
                <Text weight="semibold">Distribuția notelor</Text>
                <List hasDividers>
                  {['5', '4', '3', '2', '1'].map(rating => (
                    <ListItem key={rating} label={`${rating} stele`} endContent={
                      <Text hasTabularNumbers>{data.totals.ratings[rating] ?? suppressed}</Text>
                    } />
                  ))}
                </List>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={3} hAlign="start" width="100%">
                <Text weight="semibold">Top blocaje</Text>
                {data.totals.blockers.length === 0 ? (
                  <Text type="label" color="secondary">
                    Nicio blocare cu cel puțin 3 răspunsuri. Pragul protejează răspunsurile individuale.
                  </Text>
                ) : (
                  <List hasDividers>
                    {data.totals.blockers.map(blocker => (
                      <ListItem key={blocker.key} label={blocker.label} endContent={
                        <Text hasTabularNumbers>{blocker.count}</Text>
                      } />
                    ))}
                  </List>
                )}
              </VStack>
            </Card>
          </Grid>

          <Card padding={5}>
            <VStack gap={3} hAlign="start" width="100%">
              <Text weight="semibold">Pe adunări</Text>
              <Table
                data={data.assemblies}
                columns={assemblyColumns}
                idKey="id"
                density="compact"
                emptyState={(
                  <EmptyState
                    headingLevel={2}
                    icon="search"
                    title="Niciun feedback pentru filtrul ales"
                    description="Alege altă adunare sau așteaptă primele răspunsuri."
                  />
                )}
              />
            </VStack>
          </Card>

          <Card padding={5}>
            <VStack gap={3} hAlign="start" width="100%">
              <HStack gap={3} wrap="wrap" hAlign="between" vAlign="center" width="100%">
                <Text weight="semibold">Comentarii recente</Text>
                <Text type="label" color="secondary">Maxim 100, cele mai noi primele</Text>
              </HStack>
              <Table
                data={data.comments}
                columns={commentColumns}
                idKey="id"
                density="compact"
                emptyState={(
                  <EmptyState
                    headingLevel={2}
                    icon="email"
                    title="Niciun comentariu încă"
                    description="Cardul „Cum a fost?” apare pe pagina adunării după ce se încheie."
                  />
                )}
              />
            </VStack>
          </Card>

          <Text type="label" color="secondary">{data.note}</Text>
        </>
      )}
    </>
  );
}
