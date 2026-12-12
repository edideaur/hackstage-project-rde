import {Banner} from '@astryxdesign/core/Banner';
import type {ISODateString} from '@astryxdesign/core/Calendar';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CodeBlock} from '@astryxdesign/core/CodeBlock';
import {DateInput} from '@astryxdesign/core/DateInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Table, useTableRowExpansion} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useCallback, useEffect, useMemo, useState} from 'react';

type AuditItem = {
  id: string;
  at: string;
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  detail: unknown;
  before: unknown;
  after: unknown;
  ipHash: string | null;
};

type AuditPage = {
  items: AuditItem[];
  total: number;
  limit: number;
  offset: number;
};

type Query = {
  actor: string;
  objectType: string;
  from: string;
  to: string;
  offset: number;
};

const pageSize = 50;

const objectTypeOptions = [
  {value: '', label: 'Toate obiectele'},
  {value: 'agenda_item', label: 'Punct de agendă'},
  {value: 'admin_session', label: 'Sesiune de administrare'},
  {value: 'admin_api', label: 'Acces la administrare'},
  {value: 'proposal', label: 'Propunere'},
  {value: 'membership', label: 'Apartenență'},
];

const actionLabels: Record<string, string> = {
  'admin.signin': 'Autentificare reușită',
  'admin.signin_failed': 'Autentificare eșuată',
  'admin.access_denied': 'Acces respins',
  'summary.approve': 'Rezumat aprobat și publicat',
  'summary.unpublish': 'Rezumat retras din public',
  'summary.edit': 'Rezumat modificat',
  'summary.approve_blocked': 'Aprobare blocată',
  'summary.generate': 'Ciornă generată',
  'summary.generate_failed': 'Generare eșuată',
};

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatJson(value: unknown) {
  if (value === null || value === undefined) return '—';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function buildParams(query: Query) {
  const params = new URLSearchParams();
  if (query.actor.trim()) params.set('actor', query.actor.trim());
  if (query.objectType) params.set('objectType', query.objectType);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  return params;
}

function AuditDiff({item}: {item: AuditItem}) {
  const detail = formatJson(item.detail);
  return (
    <VStack gap={3} hAlign="start" width="100%">
      <HStack gap={4} wrap="wrap">
        <Text type="label" color="secondary">Înregistrare: {item.id}</Text>
        <Text type="label" color="secondary">Hash IP: {item.ipHash ?? '—'}</Text>
      </HStack>
      <Grid columns={{minWidth: 280, max: 2, repeat: 'fit'}} gap={3} width="100%">
        <VStack gap={1} hAlign="start" width="100%">
          <Text type="label">Înainte</Text>
          {item.before === null || item.before === undefined ? (
            <Text color="secondary">Nu exista o valoare anterioară.</Text>
          ) : (
            <CodeBlock code={formatJson(item.before)} language="json" width="100%" maxHeight={280} />
          )}
        </VStack>
        <VStack gap={1} hAlign="start" width="100%">
          <Text type="label">După</Text>
          {item.after === null || item.after === undefined ? (
            <Text color="secondary">Nu a fost salvată o valoare nouă.</Text>
          ) : (
            <CodeBlock code={formatJson(item.after)} language="json" width="100%" maxHeight={280} />
          )}
        </VStack>
      </Grid>
      {detail !== '{}' && (
        <VStack gap={1} hAlign="start" width="100%">
          <Text type="label">Detalii</Text>
          <CodeBlock code={detail} language="json" width="100%" maxHeight={200} />
        </VStack>
      )}
    </VStack>
  );
}

export default function AdminAudit() {
  const [actor, setActor] = useState('');
  const [objectType, setObjectType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState<Query>({actor: '', objectType: '', from: '', to: '', offset: 0});
  const [data, setData] = useState<AuditPage | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const load = useCallback(async (next: Query, signal: AbortSignal) => {
    const params = buildParams(next);
    params.set('limit', String(pageSize));
    params.set('offset', String(next.offset));
    try {
      const response = await fetch(`/api/admin/audit?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? 'Jurnalul de audit nu a putut fi încărcat.');
      setData(payload as AuditPage);
      setError('');
    } catch (cause) {
      if (signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Jurnalul de audit nu a putut fi încărcat.');
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setExpandedKeys(new Set());
    void load(query, controller.signal);
    return () => controller.abort();
  }, [load, query]);

  const apply = useCallback(() => {
    setQuery({actor, objectType, from, to, offset: 0});
  }, [actor, objectType, from, to]);

  const reset = useCallback(() => {
    setActor('');
    setObjectType('');
    setFrom('');
    setTo('');
    setQuery({actor: '', objectType: '', from: '', to: '', offset: 0});
  }, []);

  const csvHref = useMemo(() => {
    const params = buildParams(query);
    const search = params.toString();
    return `/api/admin/audit.csv${search ? `?${search}` : ''}`;
  }, [query]);

  const columns = useMemo(() => [
    {
      key: 'at',
      header: 'Când',
      renderCell: (item: AuditItem) => <Text type="supporting">{formatDateTime(item.at)}</Text>,
    },
    {
      key: 'actor',
      header: 'Cine',
      renderCell: (item: AuditItem) => <Text type="supporting">{item.actor}</Text>,
    },
    {
      key: 'action',
      header: 'Ce s-a întâmplat',
      renderCell: (item: AuditItem) => <Text>{actionLabels[item.action] ?? item.action}</Text>,
    },
    {
      key: 'object',
      header: 'Obiect',
      renderCell: (item: AuditItem) => (
        <Text type="supporting">{item.objectType} · {item.objectId}</Text>
      ),
    },
  ], []);

  const rowExpansion = useTableRowExpansion<AuditItem>({
    expandedKeys,
    onToggle: key => {
      setExpandedKeys(current => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    },
    getRowKey: item => item.id,
    getRowLabel: item => `${actionLabels[item.action] ?? item.action} ${item.objectId}`,
    renderExpanded: item => <AuditDiff item={item} />,
    panelVariant: 'muted',
    hasRowClickExpansion: true,
  });

  const total = data?.total ?? 0;
  const limit = data?.limit ?? pageSize;
  const offset = query.offset;
  const pageNumber = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Jurnalul de audit.</Heading>
        <Text as="p" color="secondary">
          Fiecare acțiune de administrare este păstrată aici, în ordinea în care s-a întâmplat.
          Înregistrările se adaugă doar; aplicația nu le modifică și nu le șterge. Adresa IP apare
          doar ca hash, niciodată în clar.
        </Text>
      </VStack>

      <Card padding={5}>
        <VStack gap={4} hAlign="start" width="100%">
          <Grid columns={{minWidth: 200, max: 4, repeat: 'fit'}} gap={4} width="100%">
            <TextInput
              label="Autor"
              description="Nume sau email, chiar și parțial."
              value={actor}
              onChange={setActor}
              onEnter={apply}
              hasClear
            />
            <Selector
              label="Tip de obiect"
              options={objectTypeOptions}
              value={objectType}
              onChange={value => setObjectType(value ?? '')}
            />
            <DateInput
              label="De la"
              value={(from || undefined) as ISODateString | undefined}
              onChange={value => setFrom(value ?? '')}
              hasClear
            />
            <DateInput
              label="Până la"
              value={(to || undefined) as ISODateString | undefined}
              onChange={value => setTo(value ?? '')}
              hasClear
            />
          </Grid>
          <HStack gap={2} wrap="wrap">
            <Button label="Aplică filtrele" variant="primary" onClick={apply} />
            <Button label="Golește filtrele" onClick={reset} />
            <Button label="Descarcă CSV" href={csvHref} />
          </HStack>
        </VStack>
      </Card>

      {error && <Banner status="error" title={error} />}
      {isLoading && !data && <Spinner label="Se încarcă jurnalul de audit…" />}

      {data && (
        <VStack gap={3} hAlign="start" width="100%">
          <HStack gap={4} wrap="wrap" hAlign="between" vAlign="center" width="100%">
            <Text type="label" color="secondary">
              {total === 0 ? 'Nicio înregistrare' : `${total} înregistrări`}
            </Text>
            <HStack gap={2} vAlign="center">
              <Button
                label="Înapoi"
                size="sm"
                isDisabled={offset === 0 || isLoading}
                onClick={() => setQuery(current => ({...current, offset: Math.max(0, current.offset - limit)}))}
              />
              <Text type="label" color="secondary">Pagina {pageNumber} din {pageCount}</Text>
              <Button
                label="Înainte"
                size="sm"
                isDisabled={offset + limit >= total || isLoading}
                onClick={() => setQuery(current => ({...current, offset: current.offset + limit}))}
              />
            </HStack>
          </HStack>

          <Table
            data={data.items}
            columns={columns}
            idKey="id"
            density="compact"
            hasHover
            plugins={{rowExpansion}}
            emptyState={(
              <EmptyState
                headingLevel={2}
                icon="search"
                title="Nicio înregistrare pentru filtrele alese"
                description="Schimbă autorul, tipul de obiect sau perioada și încearcă din nou."
              />
            )}
          />
        </VStack>
      )}
    </>
  );
}
