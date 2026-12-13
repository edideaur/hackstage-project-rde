import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {Selector} from '@astryxdesign/core/Selector';
import {Table} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {totals, type Comparison, type MoneyData, type StatementSource} from '../../shared/royalty';
import {intlLocale} from '../i18n/core';
import {useCopy, type Copy} from '../i18n/provider';
import {assemblyPath, memberPaths, proposalPath} from '../members/navigation';
import {MetaRow, SectionHeading} from '../members/ui';
import {royaltyRequest} from './data';

export const amount = (copy: Copy, bani: number | null) => bani === null ? copy.t('money.unknown') : copy.money(bani / 100, 'RON');
export const songPath = (id: string) => `${memberPaths.songs}/${id}`;

export function countryName(copy: Copy, country: string | null) {
  if (!country) return copy.t('money.unknownCountry');
  return new Intl.DisplayNames([intlLocale[copy.language]], {type: 'region'}).of(country) ?? country;
}

export function societyName(id: string) {
  const names: Record<string, string> = {rosong: 'RoSong', 'ucmr-ada': 'UCMR-ADA', credidam: 'CREDIDAM', upfr: 'UPFR'};
  return Object.hasOwn(names, id) ? names[id] : id;
}

type Headline = Pick<ReturnType<typeof totals>, 'expectedBani' | 'receivedBani' | 'atStakeBani'>;

function overviewTotals(rows: Comparison[], statements: StatementSource[]): Headline {
  const figures = totals(rows);
  return {...figures, receivedBani: statements.length
    ? statements.reduce((total, line) => total + line.paidBani, 0) : null};
}

export function MoneyOverview({data, guest = false}: {data: MoneyData; guest?: boolean}) {
  const copy = useCopy();
  const sourcesHref = guest ? `${memberPaths.moneyDemo}/sources` : memberPaths.moneySources;
  const [selectedYear, setSelectedYear] = useState<string>();
  const yearOf = (period: string) => period.slice(0, 4);
  const years = [...new Set([...data.comparisons, ...data.statements.filter(row => row.country !== 'RO')]
    .map(row => yearOf(row.period)))].sort().reverse();
  const year = selectedYear && years.includes(selectedYear) ? selectedYear : years[0];
  const rows = data.comparisons.filter(row => yearOf(row.period) === year);
  const statements = data.statements.filter(row => row.country !== 'RO' && yearOf(row.period) === year);
  const figures = overviewTotals(rows, statements);
  const top = data.works.map(work => ({...work, ...totals(rows.filter(row => row.workId === work.id))}))
    .filter(work => (work.atStakeBani ?? 0) > 0)
    .sort((left, right) => (right.atStakeBani ?? 0) - (left.atStakeBani ?? 0)).slice(0, 4);
  const countries = [...new Set([...rows.map(row => row.country), ...statements.map(row => row.country)])];
  const societies = [...new Set([...rows, ...statements].map(row => row.societyId))];

  return (
    <VStack gap={6} width="100%">
      <VStack gap={6}>
        <HStack hAlign="between" vAlign="center" wrap="wrap" gap={2}>
          <Text color="secondary">{copy.t('money.description')}</Text>
          {years.length > 1 && <Selector label={copy.t('money.period')} isLabelHidden value={year}
            options={years.map(value => ({value, label: value}))} onChange={value => setSelectedYear(value ?? undefined)} />}
        </HStack>
        <Card width="100%" padding={5}>
          <VStack gap={3}>
            {data.connection?.synthetic && <Text color="accent" type="label">{copy.t('money.demo')}</Text>}
            <Text weight="semibold">{copy.t('money.foreignEstimate')}{year ? ` · ${year}` : ''}</Text>
            <Heading level={2} type="display-1">{amount(copy, figures.expectedBani)}</Heading>
            <MetaRow items={[
              {label: copy.t('money.received'), value: amount(copy, figures.receivedBani)},
              {label: copy.t('money.stake'), value: amount(copy, figures.atStakeBani)},
            ]} />
            <HStack gap={3} wrap="wrap">
              <Link href={sourcesHref}>{copy.t('money.evidence')}</Link>
              <Link href={guest ? '#demo-songs' : memberPaths.songs}>{copy.t('money.allSongs')}</Link>
            </HStack>
          </VStack>
        </Card>
      </VStack>

      <Text color="secondary" as="p">{data.connection?.kind === 'channel' && !statements.length ? copy.t('money.channelHint')
        : !rows.length && !statements.length ? copy.t('money.noData') : copy.t('money.amountHint')}</Text>

      <Grid columns={{minWidth: 320, max: 2, repeat: 'fit'}} gap={4}>
        {countries.length > 0 && <Breakdown sourcesHref={sourcesHref} title={copy.t('money.countries')} rows={countries.map(country => ({
          id: country ?? '-', label: countryName(copy, country),
          ...overviewTotals(rows.filter(row => row.country === country), statements.filter(row => row.country === country)),
        }))} />}
        {societies.length > 0 && <Breakdown sourcesHref={sourcesHref} title={copy.t('money.societies')} rows={societies.map(id => ({
          id, label: societyName(id), ...overviewTotals(rows.filter(row => row.societyId === id), statements.filter(row => row.societyId === id)),
        }))} />}
      </Grid>
      <Divider />
      {top.length > 0 && <VStack gap={3}>
        <SectionHeading title={copy.t('money.top')}
          action={<Button label={copy.t('money.allSongs')} href={guest ? '#demo-songs' : memberPaths.songs} />} />
        <List hasDividers>
          {top.map(work => <ListItem key={work.id}
            label={<Link href={guest ? `${memberPaths.moneyDemo}/songs/${work.id}` : songPath(work.id)} weight="semibold">{work.id} · {work.title}</Link>}
            endContent={<Text weight="semibold">{amount(copy, work.atStakeBani)}</Text>} />)}
        </List>
      </VStack>}
      {!rows.length && data.usage.length > 0 && <VStack gap={3}>
        <Heading level={2}>{copy.t('money.views')}</Heading>
        <List hasDividers>{data.usage.map(row => <ListItem key={row.id}
          label={`${row.workRef} · ${countryName(copy, row.country)} · ${copy.number(row.views)}`} />)}</List>
      </VStack>}
      {data.workspace.kind === 'artist_self' && <NextAssembly />}
    </VStack>
  );
}

function Breakdown({title, rows, sourcesHref}: {title: string; rows: Array<Headline & {id: string; label: string}>; sourcesHref: string}) {
  const copy = useCopy();
  return <VStack gap={3}>
    <Heading level={2}>{title}</Heading>
    <Table data={rows} idKey="id" density="compact" columns={[
      {key: 'label', header: title, renderCell: row => <Link href={sourcesHref}>{row.label}</Link>},
      {key: 'expectedBani', header: copy.t('money.foreignEstimate'), renderCell: row => amount(copy, row.expectedBani)},
      {key: 'receivedBani', header: copy.t('money.received'), renderCell: row => amount(copy, row.receivedBani)},
    ]} />
  </VStack>;
}

function NextAssembly() {
  const copy = useCopy();
  const [assembly, setAssembly] = useState<{id: string; title: string; date: string}>();
  const [proposal, setProposal] = useState<{id: string; title: string; status: string}>();
  useEffect(() => {
    const request = new AbortController();
    const options = {signal: request.signal, credentials: 'omit'} as const;
    void fetch('/api/assemblies', options).then(res => res.json()).then(data => {
      if (!request.signal.aborted) setAssembly(data.assemblies?.find((row: {date: string}) => new Date(row.date).getTime() >= Date.now()));
    }).catch(() => undefined);
    void fetch('/api/proposals', options).then(res => res.json()).then(data => {
      if (!request.signal.aborted) setProposal(data.proposals?.find((row: {status: string}) => row.status === 'open'));
    }).catch(() => undefined);
    return () => request.abort();
  }, []);
  return <Card width="100%" padding={5}>
    <VStack gap={3}>
      <Heading level={2}>{copy.t('home.nextAssembly')}</Heading>
      {assembly && <Link href={assemblyPath(assembly.id)}>{assembly.title} · {copy.date(assembly.date)}</Link>}
      {proposal && <Link href={proposalPath(proposal.id)}>{proposal.title}</Link>}
      <Link href={memberPaths.civicHome}>{copy.t('home.viewSocieties')}</Link>
    </VStack>
  </Card>;
}

export function PersonalMoneyCard({memberId}: {memberId: string}) {
  const copy = useCopy();
  const [summary, setSummary] = useState<Headline | null>(null);
  useEffect(() => {
    const request = new AbortController();
    void royaltyRequest<{summary: Headline | null}>('member-summary', 'GET', undefined, request.signal)
      .then(data => { if (!request.signal.aborted) setSummary(data.summary); }).catch(() => undefined);
    return () => request.abort();
  }, [memberId]);
  return <Card width="100%" padding={5}>
    <VStack gap={3}>
      <Heading level={2}>{copy.t('money.title')} · {copy.t('money.personal')}</Heading>
      {summary && <MetaRow items={[
        {label: copy.t('money.foreignEstimate'), value: amount(copy, summary.expectedBani)},
        {label: copy.t('money.received'), value: amount(copy, summary.receivedBani)},
      ]} />}
      <Link href={`${memberPaths.home}?context=personal`}>{copy.t('money.title')}</Link>
    </VStack>
  </Card>;
}
