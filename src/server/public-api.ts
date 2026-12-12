import {demoStatus, demoSummaryFor} from './demo-mode';
import {getDatabase} from './db';
import {getRequestMember, visibleIntentionCount} from './member-api';

const noStore = {'Cache-Control': 'no-store'};

type AssemblyRow = {
  id: string;
  society_id: string;
  society_name: string;
  title: string;
  date: string | Date;
  place: string;
  proxy_deadline: string | Date | null;
  proposal_deadline: string | Date | null;
  status: string;
  is_sample: boolean;
  agenda_count: number;
  proxy_rules?: unknown;
};

type ProposalRow = {
  id: string;
  society_id: string;
  society_name: string;
  title: string;
  summary: string;
  rationale: string;
  sources: unknown;
  status: string;
  threshold: number | null;
  threshold_note: string | null;
  is_sample: boolean;
  created_at: string | Date;
  backers: number;
  proposer_name?: string | null;
  proposer_public?: boolean;
  requested_action?: string | null;
};

type AssemblyItemRow = {
  id: string;
  order_index: number;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string | null;
  impact_songwriter: string | null;
  impact_producer: string | null;
  citations: unknown;
  source_document_id: string | null;
  source_url: string | null;
  status: string;
  votes_for: number;
  votes_against: number;
  votes_abstain: number;
};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function iso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return (value as T) ?? fallback;
}

async function listAssemblies() {
  const db = await getDatabase();
  const rows = await db.query<AssemblyRow>(`
    SELECT a.id, a.society_id, s.name AS society_name, a.title, a.date, a.place,
           a.proxy_deadline, a.proposal_deadline, a.status, a.is_sample,
           (SELECT count(*)::int FROM agenda_item ai
            WHERE ai.assembly_id = a.id AND ai.status = 'approved') AS agenda_count
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    ORDER BY a.date
  `);

  return json({
    assemblies: rows.map(row => ({
      id: row.id,
      society: {id: row.society_id, name: row.society_name},
      title: row.title,
      date: iso(row.date),
      place: row.place,
      proxyDeadline: iso(row.proxy_deadline),
      proposalDeadline: iso(row.proposal_deadline),
      status: row.status,
      isSample: row.is_sample,
      agendaCount: row.agenda_count,
    })),
  });
}

async function getAssembly(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({message: 'Lipsește adunarea.'}, 400);

  const db = await getDatabase();
  const rows = await db.query<AssemblyRow>(`
    SELECT a.id, a.society_id, s.name AS society_name, a.title, a.date, a.place,
           a.proxy_deadline, a.proposal_deadline, a.status, a.is_sample, s.proxy_rules,
           (SELECT count(*)::int FROM agenda_item ai
            WHERE ai.assembly_id = a.id AND ai.status = 'approved') AS agenda_count
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    WHERE a.id = $1
    LIMIT 1
  `, [id]);
  const assembly = rows[0];
  if (!assembly) return json({message: 'Adunarea nu există.'}, 404);

  const items = await db.query<AssemblyItemRow>(`
    SELECT ai.id, ai.order_index, ai.title, ai.summary_short, ai.summary_long,
           ai.impact_performer, ai.impact_songwriter, ai.impact_producer,
           ai.citations, ai.source_document_id, ai.status,
           d.source_url,
           COALESCE((SELECT c.total FROM agenda_intention_count c
             WHERE c.agenda_item_id = ai.id AND c.choice = 'for'), 0) AS votes_for,
           COALESCE((SELECT c.total FROM agenda_intention_count c
             WHERE c.agenda_item_id = ai.id AND c.choice = 'against'), 0) AS votes_against,
           COALESCE((SELECT c.total FROM agenda_intention_count c
             WHERE c.agenda_item_id = ai.id AND c.choice = 'abstain'), 0) AS votes_abstain
    FROM agenda_item ai
    LEFT JOIN document d ON d.id = ai.source_document_id
    WHERE ai.assembly_id = $1 AND ai.status = 'approved'
    ORDER BY ai.order_index
  `, [id]);

  const member = await getRequestMember(request);
  const intentions = new Map<string, string>();
  if (member && items.length > 0) {
    const votes = await db.query<{agenda_item_id: string; choice: string}>(`
      SELECT agenda_item_id, choice FROM vote_intention
      WHERE member_id = $1 AND agenda_item_id = ANY($2::text[])
    `, [member.id, items.map(item => item.id)]);
    for (const vote of votes) intentions.set(vote.agenda_item_id, vote.choice);
  }

  // Only the signed-in member's own feedback is returned. It is never part of
  // the public report and is used to show the edit state of the "Cum a fost?" card.
  let myFeedback: {
    rating: number;
    helped: string | null;
    blocker: string;
    blocked: string | null;
    comment: string | null;
    shareName: boolean;
    submittedAt: string | null;
  } | null = null;
  if (member) {
    const rows = await db.query<{
      rating: number;
      helped: string | null;
      blocker: string;
      blocked: string | null;
      comment: string | null;
      share_name: boolean;
      submitted_at: string | Date;
    }>(`
      SELECT rating, helped, blocker, blocked, comment, share_name, submitted_at
      FROM assembly_feedback WHERE member_id = $1 AND assembly_id = $2 LIMIT 1
    `, [member.id, id]);
    const row = rows[0];
    if (row) {
      myFeedback = {
        rating: row.rating,
        helped: row.helped,
        blocker: row.blocker,
        blocked: row.blocked,
        comment: row.comment,
        shareName: row.share_name,
        submittedAt: iso(row.submitted_at),
      };
    }
  }

  const demo = demoStatus();

  return json({
    demo: {
      mode: demo.mode,
      label: demo.label,
      preGeneratedLabel: demo.preGeneratedLabel,
    },
    assembly: {
      id: assembly.id,
      society: {id: assembly.society_id, name: assembly.society_name},
      title: assembly.title,
      date: iso(assembly.date),
      place: assembly.place,
      proxyDeadline: iso(assembly.proxy_deadline),
      proposalDeadline: iso(assembly.proposal_deadline),
      status: assembly.status,
      isSample: assembly.is_sample,
      proxyRules: parseJson<Record<string, unknown>>(assembly.proxy_rules, {}),
    },
    myFeedback,
    agenda: items.map(item => ({
      id: item.id,
      order: item.order_index,
      title: item.title,
      summary: item.summary_short,
      summaryLong: item.summary_long,
      isPreGenerated: demo.mode && demoSummaryFor(item.id) !== null,
      impact: {
        performer: item.impact_performer,
        songwriter: item.impact_songwriter,
        producer: item.impact_producer,
      },
      citations: parseJson<Array<{page: number; quote: string; section?: string}>>(item.citations, []),
      sourceUrl: item.source_url,
      counts: {
        for: visibleIntentionCount(item.votes_for),
        against: visibleIntentionCount(item.votes_against),
        abstain: visibleIntentionCount(item.votes_abstain),
        total: visibleIntentionCount(item.votes_for + item.votes_against + item.votes_abstain),
      },
      myChoice: intentions.get(item.id) ?? null,
    })),
  });
}

async function listProposals(request: Request) {
  const db = await getDatabase();
  const rows = await db.query<ProposalRow>(`
    SELECT p.id, p.society_id, s.name AS society_name, p.title, p.summary, p.rationale,
           p.sources, p.status, p.threshold, p.threshold_note, p.is_sample, p.created_at,
           (SELECT count(*)::int FROM backing b WHERE b.proposal_id = p.id) AS backers
    FROM proposal p
    JOIN society s ON s.id = p.society_id
    WHERE p.status IN ('open', 'closed')
    ORDER BY p.created_at DESC
  `);

  const member = await getRequestMember(request);
  const mine = new Set<string>();
  if (member) {
    const backed = await db.query<{proposal_id: string}>(
      'SELECT proposal_id FROM backing WHERE member_id = $1',
      [member.id],
    );
    for (const row of backed) mine.add(row.proposal_id);
  }

  return json({
    proposals: rows.map(row => ({
      id: row.id,
      society: {id: row.society_id, name: row.society_name},
      title: row.title,
      summary: row.summary,
      status: row.status,
      threshold: row.threshold,
      thresholdNote: row.threshold_note,
      isSample: row.is_sample,
      backers: row.backers,
      myBacking: member ? mine.has(row.id) : null,
      createdAt: iso(row.created_at),
    })),
  });
}

async function getProposal(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return json({message: 'Lipsește propunerea.'}, 400);

  const db = await getDatabase();
  const rows = await db.query<ProposalRow>(`
    SELECT p.id, p.society_id, s.name AS society_name, p.title, p.summary, p.rationale,
           p.sources, p.status, p.threshold, p.threshold_note, p.is_sample, p.created_at,
           m.name AS proposer_name, p.proposer_public, p.requested_action,
           (SELECT count(*)::int FROM backing b WHERE b.proposal_id = p.id) AS backers
    FROM proposal p
    JOIN society s ON s.id = p.society_id
    LEFT JOIN member m ON m.id = p.proposer_id
    WHERE p.id = $1 AND p.status IN ('open', 'closed')
    LIMIT 1
  `, [id]);
  const proposal = rows[0];
  if (!proposal) return json({message: 'Propunerea nu există.'}, 404);

  const named = await db.query<{name: string | null}>(`
    SELECT m.name FROM backing b JOIN member m ON m.id = b.member_id
    WHERE b.proposal_id = $1 AND b.named = true
    ORDER BY b.created_at
    LIMIT 100
  `, [id]);

  const member = await getRequestMember(request);
  let myBacking: boolean | null = null;
  let myNamed: boolean | null = null;
  if (member) {
    const backing = await db.query<{named: boolean}>(`
      SELECT named FROM backing WHERE proposal_id = $1 AND member_id = $2
    `, [id, member.id]);
    myBacking = backing.length > 0;
    myNamed = backing[0]?.named ?? null;
  }

  return json({
    proposal: {
      id: proposal.id,
      society: {id: proposal.society_id, name: proposal.society_name},
      title: proposal.title,
      summary: proposal.summary,
      rationale: proposal.rationale,
      sources: parseJson<Array<{label: string; url: string}>>(proposal.sources, []),
      status: proposal.status,
      threshold: proposal.threshold,
      thresholdNote: proposal.threshold_note,
      isSample: proposal.is_sample,
      backers: proposal.backers,
      namedBackers: named.map(row => row.name ?? 'Membru'),
      proposerName: proposal.proposer_public && proposal.proposer_name ? proposal.proposer_name : 'Membru verificat',
      requestedAction: proposal.requested_action ?? null,
      myBacking,
      myNamed,
      createdAt: iso(proposal.created_at),
    },
  });
}

export const publicApiRoutes = {
  '/api/assemblies': {GET: listAssemblies},
  '/api/assembly': {GET: getAssembly},
  '/api/proposals': {GET: listProposals},
  '/api/proposal': {GET: getProposal},
};
