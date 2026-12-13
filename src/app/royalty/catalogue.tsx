import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {Table} from '@astryxdesign/core/Table';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {useNavigate} from 'react-router';
import {totals, type Comparison, type Evidence, type Issue, type MoneyData, type StatementSource} from '../../shared/royalty';
import {useCopy} from '../i18n/provider';
import {assemblyPath, memberPaths, proposalPath} from '../members/navigation';
import {MetaRow} from '../members/ui';
import {royaltyRequest} from './data';
import {amount, countryName, societyName, songPath} from './overview';

export function Songs({data, guest = false}: {data: MoneyData; guest?: boolean}) {
  const copy = useCopy();
  const {works, comparisons, sharedWorks} = data;
  const songs = works.map(work => {
    const rows = comparisons.filter(row => row.workId === work.id);
    return {...work, ...totals(rows), pending: rows.some(row => row.pending)};
  });
  return <VStack gap={6} width="100%">
    {songs.length === 0 ? <Text>{copy.t('money.noSongs')}</Text> : <Table data={songs} idKey="id" density="compact" hasHover columns={[
      {key: 'title', header: copy.t('money.work'), renderCell: song =>
        <Link href={guest ? `${memberPaths.moneyDemo}/songs/${song.id}` : songPath(song.id)}>{song.id} · {song.title}</Link>},
      {key: 'views', header: copy.t('money.views'), renderCell: song => copy.number(song.views)},
      ...(data.workspace.kind === 'artist_self' ? [] : [{
        key: 'labelBani' as const, header: copy.t('money.labelRevenue'),
        renderCell: (song: typeof songs[number]) => amount(copy, song.labelBani),
      }]),
      {key: 'expectedBani', header: copy.t('money.foreignEstimate'), renderCell: song => amount(copy, song.expectedBani)},
      {key: 'receivedBani', header: copy.t('money.received'), renderCell: song => amount(copy, song.receivedBani)},
      {key: 'atStakeBani', header: copy.t('money.stake'), renderCell: song => amount(copy, song.atStakeBani)},
      {key: 'pending', header: copy.t('money.status'), renderCell: song => copy.t(song.pending ? 'money.pending'
        : song.expectedBani === null || song.receivedBani === null ? 'money.unreconciled' : 'money.available')},
    ]} />}
    {sharedWorks.length > 0 && <VStack gap={3}>
      <Heading level={2}>{copy.t('money.shared')}</Heading>
      <Table data={sharedWorks} idKey="id" density="compact" columns={[
        {key: 'title', header: copy.t('money.work')},
        {key: 'workspaceName', header: copy.t('money.workspace')},
        {key: 'expectedBani', header: copy.t('money.foreignEstimate'), renderCell: row => amount(copy, row.expectedBani)},
        {key: 'receivedBani', header: copy.t('money.received'), renderCell: row => amount(copy, row.receivedBani)},
      ]} />
    </VStack>}
  </VStack>;
}

export function SongDetail({data, id, guest = false}: {data: MoneyData; id: string; guest?: boolean}) {
  const copy = useCopy();
  const work = data.works.find(entry => entry.id === id);
  if (!work) return <Text>{copy.t('error.notFound')}</Text>;
  const rows = data.comparisons.filter(row => row.workId === id);
  return <VStack gap={6} width="100%">
    <VStack gap={3}>
      <Heading level={2}>{work.id} · {work.title}</Heading>
      <Text color="secondary">{work.iswc ?? copy.t('money.noIswc')} · {societyName(work.societyId)}</Text>
      {work.share !== null && <Text>{copy.t('money.share')} · {copy.number(work.share * 100)}%</Text>}
    </VStack>
    <VStack gap={3}>
      <Heading level={2}>{copy.t('money.quarters')}</Heading>
      <Comparisons rows={rows} />
    </VStack>
    <IssueList data={data} workId={id} guest={guest} />
  </VStack>;
}

function Comparisons({rows}: {rows: Comparison[]}) {
  const copy = useCopy();
  if (!rows.length) return <Text color="secondary">{copy.t('money.noData')}</Text>;
  return <List hasDividers>
    {rows.map(row => <ListItem key={`${row.workId}:${row.period}:${row.country}`} label={
      <VStack gap={3} width="100%">
        <HStack vAlign="center" hAlign="between" wrap="wrap" gap={2}>
          <Text weight="semibold">{row.workId} · {countryName(copy, row.country)} · {row.period}</Text>
          {row.pending && <Text color="accent" type="label">{copy.t('money.pending')}</Text>}
        </HStack>
        <MetaRow items={[
          {label: copy.t('money.views'), value: copy.number(row.views)},
          {label: copy.t('money.foreignEstimate'), value: amount(copy, row.expectedBani)},
          {label: copy.t('money.received'), value: amount(copy, row.receivedBani)},
          {label: copy.t('money.gap'), value: amount(copy, row.gapBani)},
        ]} />
        <SourceRows evidence={row.evidence} />
      </VStack>
    } />)}
  </List>;
}

export function StatementRows({lines}: {lines: Array<StatementSource>}) {
  const copy = useCopy();
  return <Table data={lines} idKey={line => `${line.importId}:${line.row}`} density="compact" columns={[
    {key: 'row', header: copy.t('money.source'), renderCell: line => <VStack gap={1}>
      <Text>{copy.t('money.sourceRow', {file: line.file, row: line.row})}</Text>
      {line.sourceQuote && <Text color="secondary">{line.sourceQuote}</Text>}
    </VStack>},
    {key: 'workRef', header: copy.t('money.work'), renderCell: line => line.workRef ?? line.iswc ?? line.title ?? copy.t('money.unallocated')},
    {key: 'country', header: copy.t('money.country'), renderCell: line => countryName(copy, line.country)},
    {key: 'period', header: copy.t('money.period')},
    {key: 'paidBani', header: copy.t('money.received'), renderCell: line => amount(copy, line.paidBani)},
  ]} />;
}

function SourceRows({evidence}: {evidence: Evidence}) {
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const {work, usage, statement, assumption} = evidence;
  return <VStack gap={2} hAlign="start" width="100%">
    <Button label={copy.t('money.evidence')} aria-expanded={open} variant="ghost" size="sm" onClick={() => setOpen(!open)} />
    {open && <VStack gap={3} width="100%">
      {work && <Text>{copy.t('money.repertoire')} · {work.id} · {work.iswc ?? copy.t('money.noIswc')}
        {work.share === null ? '' : ` · ${copy.t('money.share')} ${copy.number(work.share * 100)}%`}</Text>}
      {usage.map(row => <VStack key={row.id} gap={1}>
        <Text type="label">{copy.t('money.sourceUsage', {id: row.id, month: row.month})} · {copy.number(row.views)} {copy.t('money.views').toLowerCase()}</Text>
        {row.labelBani !== null && <Text>{copy.t('money.labelRevenue')} · {amount(copy, row.labelBani)}</Text>}
        {row.ugcViews > 0 && <Text>{copy.t('money.issue.ugc_usage')} · {copy.number(row.ugcViews)}</Text>}
        {row.conflict && <Text>{copy.t('money.issue.ownership_conflict')}</Text>}
        {!row.covered && <Text>{copy.t('money.issue.territory_not_covered')}</Text>}
      </VStack>)}
      {assumption && <Text type="label" color="secondary">{assumption.source} · {copy.number(assumption.rate)} {copy.t('money.rate')}
        {' · '}{copy.t('money.commission')} {copy.number(assumption.commission * 100)}% · {copy.t('money.lag')} {assumption.lagMonths}</Text>}
      {statement.length > 0 && <StatementRows lines={statement} />}
    </VStack>}
  </VStack>;
}

export function Sources({data}: {data: MoneyData}) {
  const copy = useCopy();
  return <VStack gap={6} width="100%">
    <VStack gap={3}>
      <Heading level={2}>{copy.t('money.assumptions')}</Heading>
      {data.assumptions.length > 0 && <Table data={data.assumptions} idKey="country" density="compact" columns={[
        {key: 'country', header: copy.t('money.country'), renderCell: row => countryName(copy, row.country)},
        {key: 'rate', header: copy.t('money.rate'), renderCell: row => copy.number(row.rate)},
        {key: 'commission', header: copy.t('money.commission'), renderCell: row => `${copy.number(row.commission * 100)}%`},
        {key: 'lagMonths', header: copy.t('money.lag')},
        {key: 'source', header: copy.t('money.source')},
        {key: 'confidence', header: copy.t('money.confidence')},
      ]} />}
    </VStack>
    <VStack gap={3}>
      <Heading level={2}>{copy.t('money.statement')}</Heading>
      {data.statements.length > 0 && <StatementRows lines={data.statements} />}
    </VStack>
    <VStack gap={3}>
      <Heading level={2}>{copy.t('money.quarters')}</Heading>
      <Comparisons rows={data.comparisons} />
    </VStack>
  </VStack>;
}

export function IssueList({data, workId, guest = false}: {data: MoneyData; workId?: string; guest?: boolean}) {
  const copy = useCopy();
  const issues = workId ? data.issues.filter(issue => issue.workId === workId) : data.issues;
  return <VStack gap={3} width="100%">
    {workId && <Heading level={2}>{copy.t('money.issues')}</Heading>}
    {!issues.length ? <Text color="secondary">{copy.t('money.noIssues')}</Text> : workId
      ? issues.map(issue => <Card key={issue.id} width="100%" padding={5}><IssueDetail data={data} issue={issue} guest={guest} /></Card>)
      : <List hasDividers>{issues.map(issue => <ListItem key={issue.id} label={<IssueDetail data={data} issue={issue} />} />)}</List>}
  </VStack>;
}

function IssueDetail({data, issue, guest = false}: {data: MoneyData; issue: Issue; guest?: boolean}) {
  const copy = useCopy();
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const links = data.fixes[issue.type]?.[issue.societyId] ?? [];
  const issueRef = {workspaceId: data.workspace.id, issueId: issue.id};

  async function getDraft() {
    setBusy(true);
    setError('');
    try { setDraft((await royaltyRequest<{draft: string}>('claim-draft', 'POST', issueRef)).draft); }
    catch (cause) { setError(copy.errorText(cause)); }
    finally { setBusy(false); }
  }

  return <VStack gap={3} hAlign="start" width="100%">
    <VStack gap={1} width="100%">
      <Heading level={3}>{copy.t(`money.issue.${issue.type}`)}</Heading>
      <Text color="secondary">{countryName(copy, issue.country)} · {issue.period} · {societyName(issue.societyId)}</Text>
      {issue.evidence.work && !guest && <Link href={songPath(issue.evidence.work.id)}>{issue.evidence.work.id} · {issue.evidence.work.title}</Link>}
      {issue.atStakeBani !== null && <Text weight="semibold">{copy.t('money.stake')} · {amount(copy, issue.atStakeBani)}</Text>}
    </VStack>
    <Text as="p">{copy.t(`money.fix.${issue.type}`)}</Text>
    <SourceRows evidence={issue.evidence} />
    {!guest && <Button label={copy.t('money.claim')} onClick={() => void getDraft()} isDisabled={busy} />}
    {error && <Text role="alert">{error}</Text>}
    {draft && <VStack gap={2} width="100%">
      <TextArea label={copy.t('money.draft')} description={copy.t('money.draftOnly')} value={draft} onChange={setDraft} width="100%" />
      <Button label={copy.t('money.copy')} onClick={() => {
        void navigator.clipboard.writeText(draft).then(() => setNotice(copy.t('money.copied')), () => setError(copy.t('common.errorGeneric')));
      }} />
      {notice && <Text role="status">{notice}</Text>}
    </VStack>}
    {!guest && <VStack gap={2} hAlign="start">
      {links.length > 0 && <Text weight="semibold">{copy.t('money.fix')}</Text>}
      {links.map(({proposalId, assemblyId, agendaItemId, explanation}) => <VStack key={`${proposalId}:${agendaItemId}`} gap={1}>
        <Text color="secondary">{explanation}</Text>
        {proposalId && <Link href={proposalPath(proposalId)}>{copy.t('money.openProposal')}</Link>}
        {assemblyId && agendaItemId && <Link href={`${assemblyPath(assemblyId)}#${agendaItemId}`}>{copy.t('money.agenda')}</Link>}
      </VStack>)}
      <Button label={copy.t('money.startProposal')} variant="ghost" onClick={() => void navigate(memberPaths.proposalNew, {
        state: {originIssue: issueRef, societyId: issue.societyId},
      })} />
    </VStack>}
  </VStack>;
}
