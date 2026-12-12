export const issueTypes = [
  'missing_iswc', 'territory_not_covered', 'ownership_conflict', 'split_mismatch',
  'unallocated_foreign', 'late_not_lost', 'ugc_usage',
] as const;
export type IssueType = typeof issueTypes[number];
export type WorkspaceKind = 'label' | 'publisher' | 'artist_self';
export type Workspace = {id: string; name: string; kind: WorkspaceKind; role: 'owner' | 'analyst'};

export type Work = {id: string; title: string; iswc: string | null; societyId: string; share: number | null};
export type Usage = {
  id: string; workRef: string; month: string; country: string; views: number; labelBani: number | null;
  covered: boolean; conflict: boolean; ugcViews: number;
};
export type Assumption = {
  country: string; rate: number; commission: number; lagMonths: number; source: string; confidence: string;
};
export type Statement = {
  row: number; workRef: string | null; title: string | null; iswc: string | null; societyId: string;
  country: string | null; period: string; paidBani: number; reportedShare: number | null; sourceQuote?: string;
};
export type StatementSource = Statement & {file: string; importId: string};
export type Evidence = {usage: Usage[]; statement: StatementSource[]; assumption: Assumption | null; work: Work | null};
export type Issue = {
  id: string; type: IssueType; societyId: string; workId: string | null; country: string | null;
  period: string; atStakeBani: number | null; evidence: Evidence;
};
export type Comparison = {
  workId: string; societyId: string; country: string; period: string; views: number;
  labelBani: number | null; expectedBani: number | null; receivedBani: number | null;
  gapBani: number | null; pending: boolean; evidence: Evidence;
};
export type ImportReview = {works: Work[]; lines: Statement[]; totalBani: number | null; errors: string[]};
export type ImportSummary = {
  id: string; name: string; kind: 'statement' | 'repertoire'; status: 'review' | 'confirmed' | 'failed';
  synthetic: boolean; review: ImportReview;
};
export type Connection = {
  account: string; kind: 'label' | 'publisher' | 'channel'; capabilities: {channels: number; claims: number; revenue: boolean};
  synthetic: boolean;
};
export type FixLink = {proposalId: string | null; agendaItemId: string | null; assemblyId: string | null; explanation: string};
export type MoneyData = {
  workspace: Workspace; works: Work[]; comparisons: Comparison[]; issues: Issue[]; assumptions: Assumption[];
  imports: ImportSummary[]; statements: StatementSource[]; connection: Connection | null; usage: Usage[];
  sharedWorks: {id: string; workId: string; title: string; workspaceName: string;
    expectedBani: number | null; receivedBani: number | null}[];
  fixes: Partial<Record<IssueType, Record<string, FixLink[]>>>;
};

export function totals(rows: Comparison[]) {
  const sum = (field: 'expectedBani' | 'receivedBani' | 'labelBani') => {
    const values = rows.flatMap(row => row[field] === null ? [] : [row[field]]);
    return values.length ? values.reduce((total, value) => total + value, 0) : null;
  };
  const gaps = rows.filter(row => !row.pending && row.gapBani !== null);
  return {
    views: rows.reduce((total, row) => total + row.views, 0),
    expectedBani: sum('expectedBani'), receivedBani: sum('receivedBani'), labelBani: sum('labelBani'),
    atStakeBani: gaps.length ? gaps.reduce((total, row) => total + Math.max(0, row.gapBani ?? 0), 0) : null,
  };
}
