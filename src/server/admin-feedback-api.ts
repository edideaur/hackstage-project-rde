import {csvCell} from './audit-api';
import {getDatabase, type Database} from './db';
import {minimumReportedCount, visibleCount} from './report-api';

// Admin side of the post-assembly feedback loop (EDI-65). Every handler runs
// behind requireAdmin. The payload never contains a member id, phone or email:
// a display name appears only when the member ticked "poate apărea numele meu",
// otherwise the comment is labelled "Anonim".

const noStore = {'Cache-Control': 'no-store'};

type Guard = {ok: true; user: {id: string; name: string; email: string}} | {ok: false; response: Response};
export type RequireAdmin = (request: Request) => Promise<Guard>;

export const feedbackBlockerLabels: Record<string, string> = {
  niciunul: 'Nimic',
  timp: 'Lipsă de timp',
  agenda: 'Agenda sau rezumatele',
  autentificare: 'Intrare în cont',
  procura: 'Procura sau ghidul',
  notificari: 'Notificări',
  altceva: 'Altceva',
};

type SummaryRow = {
  assembly_id: string;
  title: string;
  date: string | Date;
  status: string;
  society_id: string;
  society_name: string;
  responses: number;
  average: number | string | null;
  rating_1: number;
  rating_2: number;
  rating_3: number;
  rating_4: number;
  rating_5: number;
};

type BlockerRow = {
  assembly_id: string;
  blocker: string;
  total: number;
};

type CommentRow = {
  id: string;
  assembly_id: string;
  assembly_title: string;
  submitted_at: string | Date;
  rating: number;
  helped: string | null;
  blocker: string;
  blocked: string | null;
  comment: string | null;
  share_name: boolean;
  member_name: string | null;
};

export type FeedbackAssembly = {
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

export type FeedbackComment = {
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

export type FeedbackPayload = {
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

function iso(value: string | Date | null) {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function roundOne(value: number) {
  return Math.round(value * 10) / 10;
}

function visibleAverage(total: number, sum: number) {
  if (total < minimumReportedCount) return null;
  return roundOne(sum / total);
}

function ratingBuckets(rows: Array<{rating: number; total: number}>) {
  const totals = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0};
  for (const row of rows) {
    if (row.rating >= 1 && row.rating <= 5) totals[row.rating as 1 | 2 | 3 | 4 | 5] += row.total;
  }
  return Object.fromEntries(
    Object.entries(totals).map(([rating, count]) => [rating, visibleCount(count)]),
  ) as Record<string, number | null>;
}

function blockerList(rows: BlockerRow[]): Array<{key: string; label: string; count: number}> {
  return rows
    .filter(row => row.blocker !== 'niciunul')
    .map(row => ({
      key: row.blocker,
      label: feedbackBlockerLabels[row.blocker] ?? row.blocker,
      count: row.total,
    }))
    // The count is the frequency signal; anything under 3 stays unpublished.
    .filter(row => row.count >= minimumReportedCount)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function commentFrom(row: CommentRow): FeedbackComment {
  const isAnonymous = !row.share_name || !row.member_name;
  return {
    id: row.id,
    assemblyId: row.assembly_id,
    assemblyTitle: row.assembly_title,
    submittedAt: iso(row.submitted_at) ?? '',
    displayName: isAnonymous ? 'Anonim' : row.member_name ?? 'Anonim',
    rating: row.rating,
    helped: row.helped,
    blocker: row.blocker,
    blockerLabel: feedbackBlockerLabels[row.blocker] ?? row.blocker,
    blocked: row.blocked,
    comment: row.comment,
    isAnonymous,
  };
}

export async function buildFeedbackReport(
  db: Database,
  assemblyId: string | null = null,
): Promise<FeedbackPayload> {
  const scope = assemblyId ? 'WHERE af.assembly_id = $1' : '';
  const params = assemblyId ? [assemblyId] : [];

  const summaries = await db.query<SummaryRow>(`
    SELECT a.id AS assembly_id, a.title, a.date, a.status,
           s.id AS society_id, s.name AS society_name,
           count(*)::int AS responses,
           avg(af.rating)::float AS average,
           count(*) FILTER (WHERE af.rating = 1)::int AS rating_1,
           count(*) FILTER (WHERE af.rating = 2)::int AS rating_2,
           count(*) FILTER (WHERE af.rating = 3)::int AS rating_3,
           count(*) FILTER (WHERE af.rating = 4)::int AS rating_4,
           count(*) FILTER (WHERE af.rating = 5)::int AS rating_5
    FROM assembly_feedback af
    JOIN assembly a ON a.id = af.assembly_id
    JOIN society s ON s.id = a.society_id
    ${scope}
    GROUP BY a.id, a.title, a.date, a.status, s.id, s.name
    ORDER BY a.date DESC, a.id
  `, params);

  const blockers = await db.query<BlockerRow>(`
    SELECT af.assembly_id, af.blocker, count(*)::int AS total
    FROM assembly_feedback af
    ${scope}
    GROUP BY af.assembly_id, af.blocker
  `, params);

  const comments = await db.query<CommentRow>(`
    SELECT af.id, af.assembly_id, a.title AS assembly_title, af.submitted_at, af.rating,
           af.helped, af.blocker, af.blocked, af.comment, af.share_name,
           m.name AS member_name
    FROM assembly_feedback af
    JOIN assembly a ON a.id = af.assembly_id
    LEFT JOIN member m ON m.id = af.member_id
    ${scope}
    ORDER BY af.submitted_at DESC, af.id
    LIMIT 100
  `, params);

  const blockersByAssembly = new Map<string, BlockerRow[]>();
  for (const row of blockers) {
    const list = blockersByAssembly.get(row.assembly_id) ?? [];
    list.push(row);
    blockersByAssembly.set(row.assembly_id, list);
  }

  const assemblies: FeedbackAssembly[] = summaries.map(row => ({
    id: row.assembly_id,
    title: row.title,
    date: iso(row.date),
    status: row.status,
    society: {id: row.society_id, name: row.society_name},
    responses: visibleCount(row.responses),
    averageRating: visibleAverage(
      row.responses,
      row.rating_1 + row.rating_2 * 2 + row.rating_3 * 3 + row.rating_4 * 4 + row.rating_5 * 5,
    ),
    ratings: ratingBuckets([
      {rating: 1, total: row.rating_1},
      {rating: 2, total: row.rating_2},
      {rating: 3, total: row.rating_3},
      {rating: 4, total: row.rating_4},
      {rating: 5, total: row.rating_5},
    ]),
    blockers: blockerList(blockersByAssembly.get(row.assembly_id) ?? []),
  }));

  const rawResponses = summaries.reduce((total, row) => total + row.responses, 0);
  const ratingTotals = {
    1: summaries.reduce((total, row) => total + row.rating_1, 0),
    2: summaries.reduce((total, row) => total + row.rating_2, 0),
    3: summaries.reduce((total, row) => total + row.rating_3, 0),
    4: summaries.reduce((total, row) => total + row.rating_4, 0),
    5: summaries.reduce((total, row) => total + row.rating_5, 0),
  };
  const ratingSum = Object.entries(ratingTotals)
    .reduce((total, [rating, count]) => total + Number(rating) * count, 0);

  const blockerTotals = new Map<string, number>();
  for (const row of blockers) {
    blockerTotals.set(row.blocker, (blockerTotals.get(row.blocker) ?? 0) + row.total);
  }

  return {
    generatedAt: new Date().toISOString(),
    scope: {assemblyId},
    suppression: {
      minimum: minimumReportedCount,
      note: 'Valorile sub 3 sunt ascunse: „prea puține date”. Comentariile rămân vizibile doar echipei.',
    },
    totals: {
      responses: visibleCount(rawResponses),
      averageRating: visibleAverage(rawResponses, ratingSum),
      ratings: ratingBuckets(
        Object.entries(ratingTotals).map(([rating, total]) => ({rating: Number(rating), total})),
      ),
      blockers: blockerList(
        [...blockerTotals.entries()].map(([blocker, total]) => ({
          assembly_id: '',
          blocker,
          total,
        })),
      ),
      assemblies: visibleCount(summaries.length),
    },
    assemblies,
    comments: comments.map(commentFrom),
    note: 'Feedbackul este privat: apare doar aici, niciodată în raportul public. Numele apare doar cu acordul explicit al membrului.',
  };
}

type CsvRow = {
  assembly_title: string;
  society_name: string;
  submitted_at: string | Date;
  rating: number;
  blocker: string;
  helped: string | null;
  blocked: string | null;
  comment: string | null;
  share_name: boolean;
  member_name: string | null;
};

const feedbackCsvHeader = [
  'adunare',
  'societate',
  'trimis_la',
  'nota',
  'blocaj',
  'ce_a_ajutat',
  'ce_a_blocat',
  'comentariu',
  'nume_afisat',
];

// CSV injection guard: a leading =, +, - or @ would run as a formula in a
// spreadsheet. We prefix it with an apostrophe; the original text follows.
function safeText(value: string) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

export async function feedbackCsv(db: Database, assemblyId: string | null = null): Promise<string> {
  const rows = await db.query<CsvRow>(`
    SELECT a.title AS assembly_title, s.name AS society_name, af.submitted_at, af.rating,
           af.blocker, af.helped, af.blocked, af.comment, af.share_name, m.name AS member_name
    FROM assembly_feedback af
    JOIN assembly a ON a.id = af.assembly_id
    JOIN society s ON s.id = a.society_id
    LEFT JOIN member m ON m.id = af.member_id
    ${assemblyId ? 'WHERE af.assembly_id = $1' : ''}
    ORDER BY af.submitted_at DESC, af.id
  `, assemblyId ? [assemblyId] : []);

  const lines = [feedbackCsvHeader.join(',')];
  for (const row of rows) {
    const displayName = row.share_name && row.member_name ? row.member_name : 'Anonim';
    lines.push([
      row.assembly_title,
      row.society_name,
      iso(row.submitted_at) ?? '',
      row.rating,
      feedbackBlockerLabels[row.blocker] ?? row.blocker,
      row.helped ? safeText(row.helped) : '',
      row.blocked ? safeText(row.blocked) : '',
      row.comment ? safeText(row.comment) : '',
      displayName,
    ].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function scopeFrom(request: Request) {
  const value = new URL(request.url).searchParams.get('assemblyId');
  return value && value.trim() ? value.trim() : null;
}

export function createFeedbackRoutes(requireAdmin: RequireAdmin) {
  return {
    '/api/admin/feedback': {
      GET: async (request: Request) => {
        const guard = await requireAdmin(request);
        if (!guard.ok) return guard.response;
        try {
          return json(await buildFeedbackReport(await getDatabase(), scopeFrom(request)));
        } catch (error) {
          console.error('feedback report failed', error);
          return json({message: 'Feedbackul nu a putut fi încărcat.'}, 500);
        }
      },
    },
    '/api/admin/feedback.csv': {
      GET: async (request: Request) => {
        const guard = await requireAdmin(request);
        if (!guard.ok) return guard.response;
        try {
          const csv = await feedbackCsv(await getDatabase(), scopeFrom(request));
          const today = new Date().toISOString().slice(0, 10);
          return new Response(csv, {
            headers: {
              ...noStore,
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="quorum-feedback-${today}.csv"`,
            },
          });
        } catch (error) {
          console.error('feedback csv failed', error);
          return json({message: 'Exportul feedbackului nu a putut fi făcut.'}, 500);
        }
      },
    },
  };
}
