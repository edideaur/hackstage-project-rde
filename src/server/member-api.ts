import {createHash, randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {deleteProofFilesFor} from './membership-proof';

const sessionCookie = 'quorum_member';
const sessionMaxAgeSeconds = 30 * 24 * 60 * 60;
const noStore = {'Cache-Control': 'no-store'};

type MemberRow = {
  id: string;
  phone: string | null;
  name: string | null;
  language: string;
  created_at: string;
};

type MembershipRow = {
  society_id: string;
  name: string;
  member_number: string | null;
  status: string;
  rejection_reason: string | null;
  verified_at: string | Date | null;
  proof_status: string | null;
  proof_uploaded_at: string | Date | null;
};

type SessionPayload = {
  member: {
    id: string;
    phone: string | null;
    name: string | null;
    language: string;
    createdAt: string;
  } | null;
  memberships: Array<{
    societyId: string;
    societyName: string;
    memberNumber: string | null;
    status: string;
    rejectionReason: string | null;
    verifiedAt: string | null;
    proof: {status: string; uploadedAt: string} | null;
  }>;
};

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, {status, headers: {...noStore, ...headers}});
}

function fail(message: string, status = 400) {
  return json({message}, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function isSecureRequest() {
  return Bun.env.NODE_ENV === 'production' || Bun.env.BETTER_AUTH_URL?.startsWith('https://') === true;
}

function sessionCookieHeader(token: string, maxAge = sessionMaxAgeSeconds) {
  const parts = [
    `${sessionCookie}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isSecureRequest()) parts.push('Secure');
  return parts.join('; ');
}

export type RequestMember = MemberRow;

export async function getRequestMember(request: Request) {
  const db = await getDatabase();
  return memberSession(db, request);
}

async function memberSession(db: Database, request: Request) {
  const token = readCookie(request, sessionCookie);
  if (!token) return null;
  const rows = await db.query<MemberRow & {expires_at: string}>(`
    SELECT m.id, m.phone, m.name, m.language, m.created_at, s.expires_at
    FROM member_session s
    JOIN member m ON m.id = s.member_id
    WHERE s.token_hash = $1 AND s.expires_at > now()
    LIMIT 1
  `, [hashToken(token)]);
  return rows[0] ?? null;
}

async function sessionPayload(db: Database, member: MemberRow): Promise<SessionPayload> {
  const memberships = await db.query<MembershipRow>(`
    SELECT ms.society_id, s.name, ms.member_number, ms.status, ms.rejection_reason, ms.verified_at,
           p.status AS proof_status, p.uploaded_at AS proof_uploaded_at
    FROM membership ms
    JOIN society s ON s.id = ms.society_id
    LEFT JOIN membership_proof p ON p.member_id = ms.member_id AND p.society_id = ms.society_id
    WHERE ms.member_id = $1
    ORDER BY s.sort_order
  `, [member.id]);

  return {
    member: {
      id: member.id,
      phone: member.phone,
      name: member.name,
      language: member.language,
      createdAt: member.created_at,
    },
    memberships: memberships.map(row => ({
      societyId: row.society_id,
      societyName: row.name,
      memberNumber: row.member_number,
      status: row.status,
      rejectionReason: row.rejection_reason,
      verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
      proof: row.proof_status && row.proof_uploaded_at
        ? {status: row.proof_status, uploadedAt: new Date(row.proof_uploaded_at).toISOString()}
        : null,
    })),
  };
}

async function saveSelectedSocieties(
  db: Database,
  memberId: string,
  ids: string[],
  numbers: Record<string, unknown>,
) {
  const current = await db.query<{society_id: string}>(`
    SELECT society_id FROM membership WHERE member_id = $1
  `, [memberId]);
  for (const row of current) {
    if (!ids.includes(row.society_id)) {
      await deleteProofFilesFor(db, memberId, row.society_id);
      await db.query('DELETE FROM membership WHERE member_id = $1 AND society_id = $2', [memberId, row.society_id]);
    }
  }

  for (const societyId of ids) {
    const rawNumber = numbers[societyId];
    const memberNumber = typeof rawNumber === 'string' ? rawNumber.trim().slice(0, 40) : null;
    await db.query(`
      INSERT INTO membership (member_id, society_id, member_number, status)
      VALUES ($1, $2, $3, 'claimed')
      ON CONFLICT (member_id, society_id)
      DO UPDATE SET member_number = COALESCE(EXCLUDED.member_number, membership.member_number),
        -- A verified badge does not survive a changed member number (EDI-48).
        status = CASE WHEN membership.status = 'verified' AND EXCLUDED.member_number IS NOT NULL
                       AND EXCLUDED.member_number IS DISTINCT FROM membership.member_number
                      THEN 'claimed' ELSE membership.status END,
        verified_at = CASE WHEN membership.status = 'verified' AND EXCLUDED.member_number IS NOT NULL
                       AND EXCLUDED.member_number IS DISTINCT FROM membership.member_number
                      THEN NULL ELSE membership.verified_at END
    `, [memberId, societyId, memberNumber || null]);
  }
}

async function listSocieties(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  const rows = await db.query<{
    id: string;
    name: string;
    full_name: string;
    rights_type: string;
    collects: string;
    represents: string;
    website_url: string | null;
    statute_url: string | null;
    policy_url: string | null;
    transparency_url: string | null;
    proxy_rules: Record<string, unknown>;
  }>(`
    SELECT id, name, full_name, rights_type, collects, represents,
           website_url, statute_url, policy_url, transparency_url, proxy_rules
    FROM society
    ORDER BY sort_order
  `);

  const memberships = member
    ? await db.query<{society_id: string; status: string}>(`
        SELECT society_id, status FROM membership WHERE member_id = $1
      `, [member.id])
    : [];
  const statusBySociety = new Map(memberships.map(row => [row.society_id, row.status]));

  return json({
    societies: rows.map(row => ({
      id: row.id,
      name: row.name,
      fullName: row.full_name,
      rightsType: row.rights_type,
      collects: row.collects,
      represents: row.represents,
      links: {
        website: row.website_url,
        statute: row.statute_url,
        policy: row.policy_url,
        transparency: row.transparency_url,
      },
      proxyRules: row.proxy_rules,
      membershipStatus: statusBySociety.get(row.id) ?? null,
    })),
  });
}

async function startSession(request: Request) {
  const db = await getDatabase();
  const existing = await memberSession(db, request);
  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  if (body.consent !== true) {
    return fail('Ai nevoie de acordul pentru a stoca datele contului.');
  }

  const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (rawName.length < 2) return fail('Spune-ne cum vrei să apari în cont.');

  const ids = Array.isArray(body.societies)
    ? [...new Set(body.societies.filter((value): value is string => typeof value === 'string'))]
    : [];
  const known = await db.query<{id: string}>(`SELECT id FROM society`);
  const knownIds = new Set(known.map(row => row.id));
  if (ids.some(id => !knownIds.has(id))) return fail('Societate necunoscută.');

  const numbers = body.memberNumbers && typeof body.memberNumbers === 'object'
    ? body.memberNumbers as Record<string, unknown>
    : {};

  let member: MemberRow;
  let isNew = false;

  if (existing) {
    await db.query('UPDATE member SET name = $2 WHERE id = $1', [existing.id, rawName]);
    member = {...existing, name: rawName};
  } else {
    isNew = true;
    member = {
      id: `mem_${randomUUID()}`,
      phone: null,
      name: rawName,
      language: 'ro',
      created_at: new Date().toISOString(),
    };
    await db.query(`
      INSERT INTO member (id, phone, name, language, consent_at)
      VALUES ($1, NULL, $2, 'ro', now())
    `, [member.id, member.name]);
  }

  if (ids.length > 0) {
    await saveSelectedSocieties(db, member.id, ids, numbers);
  }

  const payload = await sessionPayload(db, member);
  if (!isNew) return json(payload);

  const token = `${randomUUID()}${randomUUID()}`;
  await db.query(`
    INSERT INTO member_session (token_hash, member_id, expires_at)
    VALUES ($1, $2, now() + interval '30 days')
  `, [hashToken(token), member.id]);

  return json(payload, 200, {'Set-Cookie': sessionCookieHeader(token)});
}

async function getSession(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({member: null, memberships: []});
  return json(await sessionPayload(db, member));
}

async function signOut(request: Request) {
  const token = readCookie(request, sessionCookie);
  if (token) {
    const db = await getDatabase();
    await db.query('DELETE FROM member_session WHERE token_hash = $1', [hashToken(token)]);
  }
  return json({ok: true}, 200, {'Set-Cookie': sessionCookieHeader('', 0)});
}

async function getMemberships(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);
  const {memberships} = await sessionPayload(db, member);
  return json({memberships});
}

async function saveMemberships(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body || !Array.isArray(body.societies)) return fail('Alege cel puțin o societate.');
  const ids = [...new Set(body.societies.filter((value): value is string => typeof value === 'string'))];
  if (ids.length > 3) return fail('Prea multe societăți.');

  const known = await db.query<{id: string}>(`SELECT id FROM society`);
  const knownIds = new Set(known.map(row => row.id));
  if (ids.some(id => !knownIds.has(id))) return fail('Societate necunoscută.');

  const numbers = body.memberNumbers && typeof body.memberNumbers === 'object'
    ? body.memberNumbers as Record<string, unknown>
    : {};

  await saveSelectedSocieties(db, member.id, ids, numbers);
  return json(await sessionPayload(db, member));
}

const minimumCount = 3;

function visibleCount(total: number) {
  return total >= minimumCount ? total : null;
}

async function intentionCounts(db: Database, agendaItemId: string) {
  const rows = await db.query<{choice: string; total: number}>(`
    SELECT choice, count(*)::int AS total
    FROM vote_intention WHERE agenda_item_id = $1
    GROUP BY choice
  `, [agendaItemId]);
  const counts = {for: 0, against: 0, abstain: 0};
  for (const row of rows) {
    if (row.choice === 'for' || row.choice === 'against' || row.choice === 'abstain') {
      counts[row.choice] = row.total;
    }
  }
  return {
    for: visibleCount(counts.for),
    against: visibleCount(counts.against),
    abstain: visibleCount(counts.abstain),
    total: counts.for + counts.against + counts.abstain,
  };
}

async function setIntention(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const agendaItemId = typeof body.agendaItemId === 'string' ? body.agendaItemId : '';
  const choice = body.choice;
  if (!agendaItemId || (choice !== 'for' && choice !== 'against' && choice !== 'abstain')) {
    return fail('Alege pentru, împotrivă sau abținere.');
  }

  const item = await db.query<{id: string}>(`
    SELECT id FROM agenda_item WHERE id = $1 AND status = 'approved' LIMIT 1
  `, [agendaItemId]);
  if (item.length === 0) return fail('Punctul de agendă nu există.', 404);

  await db.query(`
    INSERT INTO vote_intention (member_id, agenda_item_id, choice, updated_at)
    VALUES ($1, $2, $3, now())
    ON CONFLICT (member_id, agenda_item_id)
    DO UPDATE SET choice = EXCLUDED.choice, updated_at = now()
  `, [member.id, agendaItemId, choice]);

  return json({
    agendaItemId,
    myChoice: choice,
    counts: await intentionCounts(db, agendaItemId),
  });
}

async function clearIntention(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const agendaItemId = new URL(request.url).searchParams.get('agendaItemId') ?? '';
  if (!agendaItemId) return fail('Lipsește punctul de agendă.');

  await db.query('DELETE FROM vote_intention WHERE member_id = $1 AND agenda_item_id = $2', [
    member.id,
    agendaItemId,
  ]);

  return json({
    agendaItemId,
    myChoice: null,
    counts: await intentionCounts(db, agendaItemId),
  });
}

async function getProxy(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);
  const assemblyId = new URL(request.url).searchParams.get('assemblyId') ?? '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const rows = await db.query<{holder_name: string; instructions: unknown; prepared_at: string}>(`
    SELECT holder_name, instructions, prepared_at FROM proxy_form
    WHERE member_id = $1 AND assembly_id = $2 LIMIT 1
  `, [member.id, assemblyId]);
  const row = rows[0];
  return json({
    proxy: row ? {
      holderName: row.holder_name,
      instructions: typeof row.instructions === 'string' ? JSON.parse(row.instructions) : row.instructions,
      preparedAt: row.prepared_at,
    } : null,
  });
}

async function saveProxy(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId : '';
  const holderName = typeof body.holderName === 'string' ? body.holderName.trim().slice(0, 100) : '';
  if (!assemblyId) return fail('Lipsește adunarea.');
  if (holderName.length < 2) return fail('Scrie numele mandatarului.');

  const assembly = await db.query<{id: string}>(`
    SELECT id FROM assembly WHERE id = $1 LIMIT 1
  `, [assemblyId]);
  if (assembly.length === 0) return fail('Adunarea nu există.', 404);

  const items = await db.query<{id: string}>(`
    SELECT id FROM agenda_item WHERE assembly_id = $1 AND status = 'approved'
  `, [assemblyId]);
  const allowed = new Set(items.map(item => item.id));
  const rawInstructions = body.instructions && typeof body.instructions === 'object'
    ? body.instructions as Record<string, unknown>
    : {};
  const instructions: Record<string, string> = {};
  for (const [itemId, choice] of Object.entries(rawInstructions)) {
    if (allowed.has(itemId) && (choice === 'for' || choice === 'against' || choice === 'abstain')) {
      instructions[itemId] = choice;
    }
  }

  const rows = await db.query<{prepared_at: string}>(`
    INSERT INTO proxy_form (id, member_id, assembly_id, holder_name, instructions, prepared_at)
    VALUES ($1, $2, $3, $4, $5, now())
    ON CONFLICT (member_id, assembly_id)
    DO UPDATE SET holder_name = EXCLUDED.holder_name,
                  instructions = EXCLUDED.instructions,
                  prepared_at = now()
    RETURNING prepared_at
  `, [`proxy_${randomUUID()}`, member.id, assemblyId, holderName, JSON.stringify(instructions)]);

  return json({
    proxy: {
      holderName,
      instructions,
      preparedAt: rows[0]?.prepared_at,
    },
  });
}

async function backingCount(db: Database, proposalId: string) {
  const rows = await db.query<{total: number}>(
    'SELECT count(*)::int AS total FROM backing WHERE proposal_id = $1',
    [proposalId],
  );
  return rows[0]?.total ?? 0;
}

// Backing is a public, anonymous-by-default signal of support. It is never an
// official vote and requires a signed-in member.
async function setBacking(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const proposalId = typeof body.proposalId === 'string' ? body.proposalId : '';
  if (!proposalId) return fail('Lipsește propunerea.');
  const named = body.named === true;

  const proposal = await db.query<{id: string}>(
    `SELECT id FROM proposal WHERE id = $1 AND status = 'open' LIMIT 1`,
    [proposalId],
  );
  if (proposal.length === 0) return fail('Propunerea nu este deschisă pentru susținere.', 404);

  await db.query(`
    INSERT INTO backing (proposal_id, member_id, named)
    VALUES ($1, $2, $3)
    ON CONFLICT (proposal_id, member_id) DO UPDATE SET named = EXCLUDED.named
  `, [proposalId, member.id, named]);

  return json({
    proposalId,
    myBacking: true,
    myNamed: named,
    backers: await backingCount(db, proposalId),
  });
}

async function clearBacking(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const proposalId = new URL(request.url).searchParams.get('proposalId') ?? '';
  if (!proposalId) return fail('Lipsește propunerea.');

  await db.query('DELETE FROM backing WHERE proposal_id = $1 AND member_id = $2', [proposalId, member.id]);
  return json({proposalId, myBacking: false, backers: await backingCount(db, proposalId)});
}

async function deleteAccount(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);
  await deleteProofFilesFor(db, member.id);
  await db.query('DELETE FROM member WHERE id = $1', [member.id]);
  return json({ok: true}, 200, {'Set-Cookie': sessionCookieHeader('', 0)});
}

export const memberApiRoutes = {
  '/api/societies': {GET: listSocieties},
  '/api/member/session': {GET: getSession, POST: startSession},
  '/api/member/logout': {POST: signOut},
  '/api/member/memberships': {GET: getMemberships, POST: saveMemberships},
  '/api/member/intention': {PUT: setIntention, DELETE: clearIntention},
  '/api/member/proxy': {GET: getProxy, PUT: saveProxy},
  '/api/member/backing': {PUT: setBacking, DELETE: clearBacking},
  '/api/member/account': {DELETE: deleteAccount},
};
