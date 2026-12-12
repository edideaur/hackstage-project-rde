import {getDatabase, type Database} from './db';

/**
 * Public turnout report. Aggregate numbers only: one row per assembly, no
 * member identifiers, no per-society cross-tabs. Every count below the
 * suppression threshold is returned as null so the client never shows 1–2.
 *
 * The same definitions are pre-registered in docs/reporting-methodology.md.
 * Bump `methodologyVersion` there and here together when a definition changes.
 */

export const minimumReportedCount = 3;
export const methodologyVersion = '1.1';
export const methodologyDate = '2026-12-12';
export const methodologyPath = '/reporting-methodology.md';

export type ReportCountKey =
  | 'informed'
  | 'intentions'
  | 'proxies'
  | 'proxiesSent'
  | 'proxiesConfirmed'
  | 'guidesPrepared'
  | 'printedGuides'
  | 'proposalBackers';

export type ReportCounts = Record<ReportCountKey, number | null>;

export type ReportMetric = {
  key: ReportCountKey;
  label: string;
  definition: string;
};

export const reportMetrics: ReportMetric[] = [
  {
    key: 'informed',
    label: 'Membri informați',
    definition: 'Membri care au deschis cel puțin 2 puncte distincte, aprobate, din agenda adunării.',
  },
  {
    key: 'intentions',
    label: 'Intenții înregistrate',
    definition: 'Membri care au salvat cel puțin o intenție privată pe un punct aprobat. Intenția nu este vot.',
  },
  {
    key: 'proxies',
    label: 'Procuri pregătite',
    definition: 'Membri cu un formular de procură pregătit în Quorum pentru adunare. Quorum nu primește procuri semnate.',
  },
  {
    key: 'proxiesSent',
    label: 'Procuri trimise',
    definition: 'Membri care au marcat singuri „Am trimis procura” mandatarului. Este o autodeclarare; Quorum nu vede documentul.',
  },
  {
    key: 'proxiesConfirmed',
    label: 'Confirmări de la mandatar',
    definition: 'Procuri pentru care mandatarul a folosit linkul unic și a confirmat că a fost desemnat. Confirmarea este autodeclarată, nu verificată de Quorum.',
  },
  {
    key: 'guidesPrepared',
    label: 'Ghiduri pregătite',
    definition: 'Membri care au pregătit o procură sau au tipărit ghidul personal pentru adunare.',
  },
  {
    key: 'printedGuides',
    label: 'Ghiduri tipărite',
    definition: 'Membri care au apăsat explicit „Printează ghidul” pentru adunare. Nu măsurăm citirea ghidului.',
  },
  {
    key: 'proposalBackers',
    label: 'Susțineri de propuneri',
    definition: 'Membri ai societății care au susținut cel puțin o propunere deschisă. Susținerea nu este vot.',
  },
];

export type MetricComparison = {
  key: ReportCountKey;
  label: string;
  current: number | null;
  previous: number | null;
  difference: number | null;
  status: 'compared' | 'insufficient' | 'not-comparable';
  note: string | null;
};

export type ReportComparison = {
  status: 'available' | 'n/a';
  againstId: string | null;
  note: string;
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
  comparisons: MetricComparison[];
  comparison: ReportComparison;
};

export type ReportFunnelStep = {
  key: string;
  label: string;
  count: number | null;
  definition: string;
};

export type ReportMethodology = {
  version: string;
  publishedAt: string;
  path: string;
  collectionWindow: {from: string | null; to: string};
  definitions: Record<ReportCountKey, string>;
  funnelDefinitions: Array<{key: string; label: string; definition: string}>;
  exclusions: string[];
  causalLimits: string[];
};

export type ReportPayload = {
  generatedAt: string;
  methodology: ReportMethodology;
  suppression: {minimum: number; note: string};
  metrics: ReportMetric[];
  funnel: {
    note: string;
    steps: ReportFunnelStep[];
  };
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
  proxies_sent: number;
  proxies_confirmed: number;
  printed_guides: number;
  guides_prepared: number;
  proposal_backers: number;
};

type FunnelRow = {
  home_reached: number;
  joined: number;
  society_selected: number;
  assembly_opened: number;
  informed: number;
  intention_recorded: number;
  guide_prepared: number;
  proposal_backed: number;
};

export function visibleCount(total: number) {
  return total >= minimumReportedCount ? total : null;
}

function iso(value: string | Date | null) {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function comparisonsFor(
  counts: ReportCounts,
  previous: ReportAssembly['previous'],
): MetricComparison[] {
  if (!previous) return [];
  return reportMetrics.map(metric => {
    const current = counts[metric.key];
    const before = previous.counts[metric.key];
    if (metric.key === 'proposalBackers') {
      return {
        key: metric.key,
        label: metric.label,
        current,
        previous: before,
        difference: null,
        status: 'not-comparable' as const,
        note: 'Susținerea de propuneri se măsoară la nivel de societate, nu de adunare.',
      };
    }
    if (current === null || before === null) {
      return {
        key: metric.key,
        label: metric.label,
        current,
        previous: before,
        difference: null,
        status: 'insufficient' as const,
        note: 'Cel puțin una dintre valori este sub pragul de 3.',
      };
    }
    return {
      key: metric.key,
      label: metric.label,
      current,
      previous: before,
      difference: current - before,
      status: 'compared' as const,
      note: null,
    };
  });
}

function funnelSteps(row: FunnelRow | undefined): ReportFunnelStep[] {
  const definition = new Map(
    methodology().funnelDefinitions.map(step => [step.key, step.definition]),
  );
  const values: Array<{key: string; label: string; value: number}> = [
    {key: 'home', label: 'Au deschis spațiul membrilor', value: row?.home_reached ?? 0},
    {key: 'joined', label: 'Conturi create', value: row?.joined ?? 0},
    {key: 'society', label: 'Au ales o societate', value: row?.society_selected ?? 0},
    {key: 'assembly', label: 'Au deschis o adunare', value: row?.assembly_opened ?? 0},
    {key: 'informed', label: 'Au deschis 2 puncte de agendă', value: row?.informed ?? 0},
    {key: 'intention', label: 'Au notat o intenție', value: row?.intention_recorded ?? 0},
    {key: 'guide', label: 'Au pregătit procură sau ghid', value: row?.guide_prepared ?? 0},
    {key: 'backing', label: 'Au susținut o propunere', value: row?.proposal_backed ?? 0},
  ];
  return values.map(step => ({
    key: step.key,
    label: step.label,
    count: visibleCount(step.value),
    definition: definition.get(step.key) ?? '',
  }));
}

function methodology(to = new Date().toISOString()): ReportMethodology {
  const definitions = Object.fromEntries(
    reportMetrics.map(metric => [metric.key, metric.definition]),
  ) as Record<ReportCountKey, string>;
  return {
    version: methodologyVersion,
    publishedAt: methodologyDate,
    path: methodologyPath,
    collectionWindow: {
      from: null,
      to,
    },
    definitions,
    funnelDefinitions: [
      {
        key: 'home',
        label: 'Au deschis spațiul membrilor',
        definition: 'Membri autentificați care au încărcat pagina Acasă. Vizitatorii anonimi nu sunt numărați.',
      },
      {
        key: 'joined',
        label: 'Conturi create',
        definition: 'Conturi de membru existente în Quorum, inclusiv rândurile demonstrative marcate ca eșantion.',
      },
      {
        key: 'society',
        label: 'Au ales o societate',
        definition: 'Membri cu cel puțin o apartenență declarată la o societate.',
      },
      {
        key: 'assembly',
        label: 'Au deschis o adunare',
        definition: 'Membri care au deschis pagina unei adunări neanulate.',
      },
      {
        key: 'informed',
        label: 'Au deschis 2 puncte de agendă',
        definition: 'Membri care au deschis cel puțin 2 puncte distincte, aprobate, într-o adunare.',
      },
      {
        key: 'intention',
        label: 'Au notat o intenție',
        definition: 'Membri cu cel puțin o intenție privată pe un punct aprobat.',
      },
      {
        key: 'guide',
        label: 'Au pregătit procură sau ghid',
        definition: 'Membri cu o procură pregătită sau cu o tipărire explicită a ghidului personal.',
      },
      {
        key: 'backing',
        label: 'Au susținut o propunere',
        definition: 'Membri care au susținut cel puțin o propunere deschisă.',
      },
    ],
    exclusions: [
      'Adunările anulate și punctele neaprobate (ciornă, în așteptare) nu intră în niciun număr.',
      'Vizitatorii fără cont nu sunt urmăriți: nu avem vizite anonime, adrese IP sau identificatori de dispozitiv.',
      'Nu publicăm tabele încrucișate pe societăți, vârstă, gen sau orice altă dimensiune.',
      'Rândurile demonstrative (isSample) apar ca atare; nu sunt prezentate ca participare reală.',
    ],
    causalLimits: [
      'Numerele arată activitate în Quorum, nu cauzalitate. Nu putem spune că un rezumat a schimbat un vot.',
      'Quorum nu ține voturi oficiale și nu știe cine a participat fizic la adunare.',
      'Diferențele între adunări pot veni din sezon, mobilizare externă, schimbarea numărului de membri sau din modificarea produsului.',
      'Membrii care nu intră în Quorum nu apar, deci numerele nu măsoară participarea totală a societății.',
      'Susținerile de propuneri sunt un semnal public la nivel de societate, nu un rezultat al adunării.',
      'Comparațiile se fac doar în interiorul aceleiași societăți; nu comparăm societăți între ele.',
    ],
  };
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
           (SELECT count(*)::int FROM proxy_delivery pd
             WHERE pd.assembly_id = a.id AND pd.sent_at IS NOT NULL) AS proxies_sent,
           (SELECT count(*)::int FROM proxy_delivery pd
             WHERE pd.assembly_id = a.id AND pd.confirmed_at IS NOT NULL) AS proxies_confirmed,
           (SELECT count(DISTINCT me.member_id)::int FROM member_event me
             WHERE me.assembly_id = a.id AND me.kind = 'guide_print') AS printed_guides,
           (SELECT count(*)::int FROM (
              SELECT pf.member_id FROM proxy_form pf WHERE pf.assembly_id = a.id
              UNION
              SELECT me.member_id FROM member_event me
                WHERE me.assembly_id = a.id AND me.kind = 'guide_print'
            ) guide_members) AS guides_prepared,
           (SELECT count(DISTINCT b.member_id)::int
              FROM backing b
              JOIN proposal p ON p.id = b.proposal_id
              WHERE p.society_id = a.society_id AND p.status = 'open') AS proposal_backers
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    WHERE a.status <> 'cancelled'
    ORDER BY a.date ASC, a.id ASC
  `);

  const funnelRows = await database.query<FunnelRow>(`
    SELECT
      (SELECT count(DISTINCT me.member_id)::int FROM member_event me
        WHERE me.kind = 'home_visit') AS home_reached,
      (SELECT count(*)::int FROM member) AS joined,
      (SELECT count(DISTINCT ms.member_id)::int FROM membership ms) AS society_selected,
      (SELECT count(DISTINCT me.member_id)::int
         FROM member_event me
         JOIN assembly a ON a.id = me.assembly_id
         WHERE me.kind = 'assembly_open' AND a.status <> 'cancelled') AS assembly_opened,
      (SELECT count(*)::int FROM (
         SELECT av.member_id
         FROM agenda_view av
         JOIN agenda_item ai ON ai.id = av.agenda_item_id
         JOIN assembly a ON a.id = ai.assembly_id
         WHERE ai.status = 'approved' AND a.status <> 'cancelled'
         GROUP BY av.member_id
         HAVING count(DISTINCT av.agenda_item_id) >= 2
       ) informed_funnel) AS informed,
      (SELECT count(DISTINCT vi.member_id)::int
         FROM vote_intention vi
         JOIN agenda_item ai ON ai.id = vi.agenda_item_id
         JOIN assembly a ON a.id = ai.assembly_id
         WHERE ai.status = 'approved' AND a.status <> 'cancelled') AS intention_recorded,
      (SELECT count(*)::int FROM (
         SELECT pf.member_id FROM proxy_form pf
         UNION
         SELECT me.member_id FROM member_event me WHERE me.kind = 'guide_print'
       ) guide_members) AS guide_prepared,
      (SELECT count(DISTINCT b.member_id)::int FROM backing b) AS proposal_backed
  `);

  const previousBySociety = new Map<string, ReportAssembly>();
  const assemblies: ReportAssembly[] = rows.map(row => {
    const counts: ReportCounts = {
      informed: visibleCount(row.informed),
      intentions: visibleCount(row.intentions),
      proxies: visibleCount(row.proxies),
      proxiesSent: visibleCount(row.proxies_sent),
      proxiesConfirmed: visibleCount(row.proxies_confirmed),
      guidesPrepared: visibleCount(row.guides_prepared),
      printedGuides: visibleCount(row.printed_guides),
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
      comparisons: [],
      comparison: {
        status: 'n/a',
        againstId: null,
        note: 'n/a — nu există o adunare publică anterioară pentru această societate.',
      },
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
      assembly.comparisons = comparisonsFor(assembly.counts, assembly.previous);
      assembly.comparison = {
        status: 'available',
        againstId: previous.id,
        note: `Comparat cu adunarea anterioară a aceleiași societăți: „${previous.title}”.`,
      };
    }
    previousBySociety.set(assembly.society.id, assembly);
  }

  const generatedAt = new Date().toISOString();
  const method = methodology(generatedAt);

  return {
    generatedAt,
    methodology: method,
    suppression: {
      minimum: minimumReportedCount,
      note: 'Valorile sub 3 sunt ascunse: „prea puține date”.',
    },
    metrics: reportMetrics,
    funnel: {
      note: 'Fiecare pas numără membri distinct care au făcut acțiunea, nu doar pe cei din pasul anterior. Nu este o cohortă și nu măsoară vizitatorii anonimi.',
      steps: funnelSteps(funnelRows[0]),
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
