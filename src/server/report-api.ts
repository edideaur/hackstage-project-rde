import {getDatabase, type Database} from './db';

/**
 * Public turnout report. Aggregate numbers only: one row per assembly, no
 * member identifiers, no per-society cross-tabs. Every count below the
 * suppression threshold is returned as null so the client never shows 1–2.
 */

export const minimumReportedCount = 3;

export type ReportCounts = {
  /** Distinct members who opened at least 2 distinct approved agenda items. */
  informed: number | null;
  /** Distinct members with at least one vote intention on an approved item. */
  intentions: number | null;
  /** Proxy forms prepared for the assembly. */
  proxies: number | null;
  /** Distinct members of the society backing at least one open proposal. */
  proposalBackers: number | null;
};

export type ReportAssembly = {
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

export type ReportPayload = {
  generatedAt: string;
  suppression: {minimum: number; note: string};
  assemblies: ReportAssembly[];
};

type AssemblyRow = {
  id: string;
  society_id: string;
  society_name: string;
  title: string;
  date: string | Date;
  status: string;
  is_sample: boolean;
  agenda_items: number;
  informed: number;
  intentions: number;
  proxies: number;
  proposal_backers: number;
};

export function visibleCount(total: number) {
  return total >= minimumReportedCount ? total : null;
}

function iso(value: string | Date | null) {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

export async function buildReport(database: Database): Promise<ReportPayload> {
  const rows = await database.query<AssemblyRow>(`
    SELECT a.id, a.society_id, s.name AS society_name, a.title, a.date, a.status, a.is_sample,
           (SELECT count(*)::int FROM agenda_item ai
             WHERE ai.assembly_id = a.id AND ai.status = 'approved') AS agenda_items,
           (SELECT count(*)::int FROM (
              SELECT av.member_id
              FROM agenda_view av
              JOIN agenda_item ai ON ai.id = av.agenda_item_id
              WHERE ai.assembly_id = a.id AND ai.status = 'approved'
              GROUP BY av.member_id
              HAVING count(DISTINCT av.agenda_item_id) >= 2
            ) informed_members) AS informed,
           (SELECT count(DISTINCT vi.member_id)::int
              FROM vote_intention vi
              JOIN agenda_item ai ON ai.id = vi.agenda_item_id
              WHERE ai.assembly_id = a.id AND ai.status = 'approved') AS intentions,
           (SELECT count(*)::int FROM proxy_form pf
             WHERE pf.assembly_id = a.id) AS proxies,
           (SELECT count(DISTINCT b.member_id)::int
              FROM backing b
              JOIN proposal p ON p.id = b.proposal_id
              WHERE p.society_id = a.society_id AND p.status = 'open') AS proposal_backers
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    WHERE a.status <> 'cancelled'
    ORDER BY a.date ASC, a.id ASC
  `);

  const previousBySociety = new Map<string, ReportAssembly>();
  const assemblies: ReportAssembly[] = rows.map(row => {
    const counts: ReportCounts = {
      informed: visibleCount(row.informed),
      intentions: visibleCount(row.intentions),
      proxies: visibleCount(row.proxies),
      proposalBackers: visibleCount(row.proposal_backers),
    };
    return {
      id: row.id,
      society: {id: row.society_id, name: row.society_name},
      title: row.title,
      date: iso(row.date),
      status: row.status,
      isSample: row.is_sample,
      agendaItemCount: row.agenda_items,
      counts,
      previous: null,
    };
  });

  // Rows are ordered oldest first, so the map holds the previous assembly of the
  // same society while walking forward. Comparison stays per assembly; we never
  // join two societies into a cross-tab.
  for (const assembly of assemblies) {
    const previous = previousBySociety.get(assembly.society.id);
    if (previous) {
      assembly.previous = {
        id: previous.id,
        title: previous.title,
        date: previous.date,
        counts: previous.counts,
      };
    }
    previousBySociety.set(assembly.society.id, assembly);
  }

  return {
    generatedAt: new Date().toISOString(),
    suppression: {
      minimum: minimumReportedCount,
      note: 'Valorile sub 3 sunt ascunse: „prea puține date”.',
    },
    assemblies: assemblies.reverse(),
  };
}

const noStore = {'Cache-Control': 'no-store'};

export function createReportRoutes(getDb: () => Promise<Database> = getDatabase) {
  return {
    '/api/report': {
      GET: async () => {
        const db = await getDb();
        return Response.json(await buildReport(db), {headers: noStore});
      },
    },
  };
}

export const reportApiRoutes = createReportRoutes();
