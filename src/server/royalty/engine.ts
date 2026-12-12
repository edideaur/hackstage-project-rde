import type {Assumption, Comparison, Evidence, Issue, IssueType, StatementSource, Usage, Work} from '../../shared/royalty';

const keyOf = (...parts: (string | null)[]) => JSON.stringify(parts);
const normalized = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();

export function matchStatement(line: StatementSource, works: Work[]) {
  const candidates = works.filter(work => work.societyId === line.societyId);
  const unique = (matches: Work[]) => matches.length === 1 ? matches[0] : undefined;
  if (line.iswc) return unique(candidates.filter(work => work.iswc === line.iswc));
  if (line.workRef) return unique(candidates.filter(work => work.id === line.workRef));
  if (line.title) return unique(candidates.filter(work => normalized(work.title) === normalized(line.title!)));
}

function quarter(month: string) {
  return `${month.slice(0, 4)}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`;
}

function isPending(period: string, lagMonths: number, asOf: Date) {
  const year = Number(period.slice(0, 4));
  const endMonth = Number(period.at(-1)) * 3;
  return asOf.getTime() < Date.UTC(year, endMonth + lagMonths, 1);
}

export function computeRoyalties({
  works, usage, statements, assumptions, asOf,
}: {
  works: Work[]; usage: Usage[]; statements: StatementSource[]; assumptions: Assumption[]; asOf: Date;
}) {
  const byWork = new Map(works.map(work => [work.id, work]));
  const byCountry = new Map(assumptions.map(assumption => [assumption.country, assumption]));
  const groups = new Map<string, {work: Work; country: string; period: string; usage: Usage[]; statement: StatementSource[]}>();
  const unallocated = new Map<string, StatementSource[]>();
  const issues: Issue[] = [];
  const comparisons: Comparison[] = [];

  function group(work: Work, country: string, period: string) {
    const key = keyOf(work.id, country, period);
    const found = groups.get(key);
    if (found) return found;
    const entry = {work, country, period, usage: [] as Usage[], statement: [] as StatementSource[]};
    groups.set(key, entry);
    return entry;
  }

  for (const row of usage) {
    const work = byWork.get(row.workRef);
    if (work && row.country !== 'RO') group(work, row.country, quarter(row.month)).usage.push(row);
  }
  for (const row of statements) {
    if (row.country === 'RO') continue;
    const work = matchStatement(row, works);
    if (work && row.country) {
      group(work, row.country, row.period).statement.push(row);
    } else {
      const key = keyOf(row.societyId, row.country, row.period);
      const rows = unallocated.get(key) ?? [];
      rows.push(row);
      unallocated.set(key, rows);
    }
  }

  for (const {work, country, period, usage: rows, statement} of groups.values()) {
    const assumption = byCountry.get(country) ?? null;
    const evidence = {work, assumption, usage: rows, statement};
    const views = rows.reduce((sum, row) => sum + row.views, 0);
    const labelBani = rows.length > 0 && rows.every(row => row.labelBani !== null)
      ? rows.reduce((sum, row) => sum + (row.labelBani ?? 0), 0) : null;
    const expectedBani = assumption && rows.length && work.share !== null
      ? Math.round(views / 1000 * assumption.rate * (1 - assumption.commission) * work.share) : null;
    const receivedBani = statement.length ? statement.reduce((sum, row) => sum + row.paidBani, 0) : null;
    const pending = assumption ? isPending(period, assumption.lagMonths, asOf) : false;
    const gapBani = expectedBani !== null && receivedBani !== null ? expectedBani - receivedBani : null;
    const atStakeBani = !pending && gapBani !== null ? Math.max(0, gapBani) : null;

    comparisons.push({workId: work.id, societyId: work.societyId, country, period, views, labelBani,
      expectedBani, receivedBani, gapBani, pending, evidence});
    const addIssue = (type: IssueType, amount: number | null = atStakeBani) => {
      issues.push({id: keyOf(type, work.id, country, period), type, workId: work.id, societyId: work.societyId,
        country, period, atStakeBani: amount, evidence});
    };
    if (!work.iswc && views > 0) addIssue('missing_iswc');
    if (rows.some(row => !row.covered && row.views > 0)) addIssue('territory_not_covered');
    if (rows.some(row => row.conflict && row.views > 0)) addIssue('ownership_conflict');
    if (work.share !== null && statement.some(row => row.reportedShare !== null && Math.abs(row.reportedShare - work.share!) > 0.0001)) {
      addIssue('split_mismatch');
    }
    if (pending && expectedBani !== null && expectedBani > (receivedBani ?? 0)) addIssue('late_not_lost', null);
    if (rows.some(row => row.ugcViews > 0)) addIssue('ugc_usage', null);
  }

  for (const statement of unallocated.values()) {
    const first = statement[0];
    const evidence: Evidence = {work: null, usage: [], statement, assumption: null};
    issues.push({id: keyOf('unallocated_foreign', first.societyId, first.country, first.period), type: 'unallocated_foreign',
      societyId: first.societyId, workId: null, country: first.country, period: first.period, atStakeBani: null, evidence});
  }
  return {comparisons, issues};
}

