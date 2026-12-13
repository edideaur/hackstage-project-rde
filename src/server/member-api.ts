import {createHash, randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {deleteProofFilesFor} from './membership-proof';

const sessionCookie = 'quorum_member';
const sessionMaxAgeSeconds = 30 * 24 * 60 * 60;
const noStore = {'Cache-Control': 'no-store'};

// Bump this whenever the privacy notice changes in a way that needs fresh consent.
export const consentVersion = 'privacy-2026-12-12';
export const deleteConfirmation = 'ȘTERGE';
export const deleteConfirmations = ['ȘTERGE', 'DELETE', 'TÖRLÉS'];

type MemberRow = {
  id: string;
  phone: string | null;
  name: string | null;
  language: string;
  consent_at: string | null;
  consent_version: string | null;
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
    consentAt: string | null;
    consentVersion: string | null;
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

type MemberLanguage = 'ro' | 'en' | 'hu';

const memberLanguages: MemberLanguage[] = ['ro', 'en', 'hu'];

type MemberErrorCode =
  | 'session_required'
  | 'invalid_request'
  | 'consent_required'
  | 'name_required'
  | 'unknown_society'
  | 'too_many_societies'
  | 'agenda_item_missing'
  | 'agenda_item_not_found'
  | 'agenda_item_not_published'
  | 'choice_required'
  | 'invalid_language';

const memberErrorCopy: Record<MemberErrorCode, Record<MemberLanguage, string>> = {
  session_required: {
    ro: 'Trebuie să intri în cont.',
    en: 'You need to sign in.',
    hu: 'Be kell jelentkezned.',
  },
  invalid_request: {
    ro: 'Cererea nu este validă.',
    en: 'The request is not valid.',
    hu: 'A kérés érvénytelen.',
  },
  consent_required: {
    ro: 'Ai nevoie de acordul pentru a stoca datele contului.',
    en: 'We need your consent to store the account data.',
    hu: 'A fiókadatok tárolásához hozzájárulásra van szükség.',
  },
  name_required: {
    ro: 'Spune-ne cum vrei să apari în cont.',
    en: 'Tell us how you want to appear in your account.',
    hu: 'Mondd el, hogyan szeretnél megjelenni a fiókodban.',
  },
  unknown_society: {
    ro: 'Societate necunoscută.',
    en: 'Unknown society.',
    hu: 'Ismeretlen szervezet.',
  },
  too_many_societies: {
    ro: 'Prea multe societăți.',
    en: 'Too many societies.',
    hu: 'Túl sok szervezet.',
  },
  agenda_item_missing: {
    ro: 'Lipsește punctul de agendă.',
    en: 'The agenda item is missing.',
    hu: 'Hiányzik a napirendi pont.',
  },
  agenda_item_not_found: {
    ro: 'Punctul de agendă nu există.',
    en: 'The agenda item does not exist.',
    hu: 'A napirendi pont nem létezik.',
  },
  agenda_item_not_published: {
    ro: 'Punctul de agendă nu este publicat.',
    en: 'The agenda item is not published.',
    hu: 'A napirendi pont nincs közzétéve.',
  },
  choice_required: {
    ro: 'Alege pentru, împotrivă sau abținere.',
    en: 'Choose for, against or abstain.',
    hu: 'Válassz: mellette, ellene vagy tartózkodás.',
  },
  invalid_language: {
    ro: 'Limba aleasă nu este disponibilă.',
    en: 'The chosen language is not available.',
    hu: 'A választott nyelv nem elérhető.',
  },
};

/** `?lang=` wins over Accept-Language; anything unknown falls back to Romanian. */
function requestLanguage(request: Request): MemberLanguage {
  const explicit = new URL(request.url).searchParams.get('lang')?.slice(0, 2).toLowerCase();
  const fromHeader = request.headers.get('accept-language')?.slice(0, 2).toLowerCase();
  const candidate = explicit ?? fromHeader;
  return memberLanguages.includes(candidate as MemberLanguage)
    ? candidate as MemberLanguage
    : 'ro';
}

/** Stable code plus a message in the caller's language. Existing tests without
 * an Accept-Language header still receive the Romanian text. */
function failCode(request: Request, code: MemberErrorCode, status = 400) {
  const language = requestLanguage(request);
  return json({message: memberErrorCopy[code][language], code}, status);
}

function unauthorized(request: Request) {
  return failCode(request, 'session_required', 401);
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

export function isSecureRequest() {
  return Bun.env.NODE_ENV === 'production' || Bun.env.BETTER_AUTH_URL?.startsWith('https://') === true;
}

export function sessionCookieHeader(token: string, maxAge = sessionMaxAgeSeconds) {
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

export async function getRequestMember(request: Request, db?: Database) {
  return memberSession(db ?? await getDatabase(), request);
}

async function memberSession(db: Database, request: Request) {
  const token = readCookie(request, sessionCookie);
  if (!token) return null;
  const rows = await db.query<MemberRow & {expires_at: string}>(`
    SELECT m.id, m.phone, m.name, m.language, m.consent_at, m.consent_version,
           m.created_at, s.expires_at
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
      consentAt: member.consent_at,
      consentVersion: member.consent_version,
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
  return startSessionWithDatabase(db, request);
}

export async function startSessionWithDatabase(db: Database, request: Request) {
  const existing = await memberSession(db, request);
  const body = await readJson(request);
  if (!body) return failCode(request, 'invalid_request');
  if (body.consent !== true) {
    return failCode(request, 'consent_required');
  }

  const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (rawName.length < 2) return failCode(request, 'name_required');

  const ids = Array.isArray(body.societies)
    ? [...new Set(body.societies.filter((value): value is string => typeof value === 'string'))]
    : [];
  const known = await db.query<{id: string}>(`SELECT id FROM society`);
  const knownIds = new Set(known.map(row => row.id));
  if (ids.some(id => !knownIds.has(id))) return failCode(request, 'unknown_society');

  const numbers = body.memberNumbers && typeof body.memberNumbers === 'object'
    ? body.memberNumbers as Record<string, unknown>
    : {};
  const requestedLanguage = memberLanguages.includes(body.language as MemberLanguage)
    ? body.language as MemberLanguage
    : undefined;

  let member: MemberRow;
  let isNew = false;

  if (existing) {
    const language = requestedLanguage ?? existing.language;
    await db.query(`
      UPDATE member
      SET name = $2,
          language = $4,
          consent_at = COALESCE(consent_at, now()),
          consent_version = COALESCE(consent_version, $3)
      WHERE id = $1
    `, [existing.id, rawName, consentVersion, language]);
    member = {
      ...existing,
      name: rawName,
      language,
      consent_at: existing.consent_at ?? new Date().toISOString(),
      consent_version: existing.consent_version ?? consentVersion,
    };
  } else {
    isNew = true;
    member = {
      id: `mem_${randomUUID()}`,
      phone: null,
      name: rawName,
      language: requestedLanguage ?? 'ro',
      consent_at: new Date().toISOString(),
      consent_version: consentVersion,
      created_at: new Date().toISOString(),
    };
    await db.query(`
      INSERT INTO member (id, phone, name, language, consent_at, consent_version)
      VALUES ($1, NULL, $2, $3, now(), $4)
    `, [member.id, member.name, member.language, consentVersion]);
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

async function updateLanguage(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  const language = body?.language;
  if (!memberLanguages.includes(language as MemberLanguage)) {
    return failCode(request, 'invalid_language');
  }
  await db.query('UPDATE member SET language = $2 WHERE id = $1', [member.id, language]);
  return json({ok: true, language});
}

async function getMemberships(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);
  const {memberships} = await sessionPayload(db, member);
  return json({memberships});
}

async function saveMemberships(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  if (!body || !Array.isArray(body.societies)) return fail('Alege cel puțin o societate.');
  const ids = [...new Set(body.societies.filter((value): value is string => typeof value === 'string'))];
  if (ids.length > 3) return failCode(request, 'too_many_societies');

  const known = await db.query<{id: string}>(`SELECT id FROM society`);
  const knownIds = new Set(known.map(row => row.id));
  if (ids.some(id => !knownIds.has(id))) return failCode(request, 'unknown_society');

  const numbers = body.memberNumbers && typeof body.memberNumbers === 'object'
    ? body.memberNumbers as Record<string, unknown>
    : {};

  await saveSelectedSocieties(db, member.id, ids, numbers);
  return json(await sessionPayload(db, member));
}

export const minimumIntentionCount = 3;

// Small-count suppression applies to the total too: a raw total of 1 or 2
// would tell a reader that one or two other members acted, which the per-choice
// suppression exists to hide. Keep zero indistinguishable from one or two, as
// the reporting methodology promises.
export function visibleIntentionCount(total: number) {
  return total >= minimumIntentionCount ? total : null;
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
    for: visibleIntentionCount(counts.for),
    against: visibleIntentionCount(counts.against),
    abstain: visibleIntentionCount(counts.abstain),
    total: visibleIntentionCount(counts.for + counts.against + counts.abstain),
  };
}

async function setIntention(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  if (!body) return failCode(request, 'invalid_request');
  const agendaItemId = typeof body.agendaItemId === 'string' ? body.agendaItemId : '';
  const choice = body.choice;
  if (!agendaItemId || (choice !== 'for' && choice !== 'against' && choice !== 'abstain')) {
    return failCode(request, 'choice_required');
  }

  const item = await db.query<{id: string}>(`
    SELECT id FROM agenda_item WHERE id = $1 AND status = 'approved' LIMIT 1
  `, [agendaItemId]);
  if (item.length === 0) return failCode(request, 'agenda_item_not_found', 404);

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
  if (!member) return unauthorized(request);

  const agendaItemId = new URL(request.url).searchParams.get('agendaItemId') ?? '';
  if (!agendaItemId) return failCode(request, 'agenda_item_missing');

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

// "Informed" means a member opened at least two distinct approved agenda items
// of the assembly. We store one idempotent row per item and never keep a
// reading history or any vote data next to it.
export async function handleAgendaView(
  request: Request,
  getDb: () => Promise<Database> = getDatabase,
) {
  const db = await getDb();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  if (!body) return failCode(request, 'invalid_request');
  const agendaItemId = typeof body.agendaItemId === 'string' ? body.agendaItemId.trim() : '';
  if (!agendaItemId) return failCode(request, 'agenda_item_missing');

  // A view only counts for a published assembly: the item is approved and the
  // assembly was not cancelled. Next year's draft agenda stays out of the report.
  const item = await db.query<{id: string}>(`
    SELECT ai.id
    FROM agenda_item ai
    JOIN assembly a ON a.id = ai.assembly_id
    WHERE ai.id = $1 AND ai.status = 'approved' AND a.status <> 'cancelled'
    LIMIT 1
  `, [agendaItemId]);
  if (item.length === 0) return failCode(request, 'agenda_item_not_published', 404);

  const inserted = await db.query<{agenda_item_id: string}>(`
    INSERT INTO agenda_view (member_id, agenda_item_id, viewed_at)
    VALUES ($1, $2, now())
    ON CONFLICT (member_id, agenda_item_id) DO NOTHING
    RETURNING agenda_item_id
  `, [member.id, agendaItemId]);

  return json({agendaItemId, recorded: inserted.length > 0});
}

// Activation counters (EDI-64). We store one idempotent row per
// (member, kind, assembly): no IP, device id, referrer or re-open timestamp.
// Anonymous visitors are never counted.
const memberEventKinds = new Set(['home_visit', 'assembly_open', 'guide_print']);

export async function handleMemberEvent(
  request: Request,
  getDb: () => Promise<Database> = getDatabase,
) {
  const db = await getDb();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const kind = typeof body.kind === 'string' ? body.kind : '';
  if (!memberEventKinds.has(kind)) return fail('Tip de eveniment necunoscut.');

  const rawAssemblyId = typeof body.assemblyId === 'string' ? body.assemblyId.trim() : '';
  let assemblyId: string | null = null;
  if (kind !== 'home_visit') {
    if (!rawAssemblyId) return fail('Lipsește adunarea.');
    const assembly = await db.query<{id: string}>(`
      SELECT id FROM assembly WHERE id = $1 AND status <> 'cancelled' LIMIT 1
    `, [rawAssemblyId]);
    if (assembly.length === 0) return fail('Adunarea nu există.', 404);
    assemblyId = rawAssemblyId;
  }

  const inserted = await db.query<{id: string}>(`
    INSERT INTO member_event (id, member_id, assembly_id, kind, occurred_at)
    VALUES ($1, $2, $3, $4, now())
    ON CONFLICT (member_id, kind, (COALESCE(assembly_id, ''))) DO NOTHING
    RETURNING id
  `, [`evt_${randomUUID()}`, member.id, assemblyId, kind]);

  return json({kind, assemblyId, recorded: inserted.length > 0});
}

const feedbackBlockers = new Set([
  'niciunul',
  'timp',
  'agenda',
  'autentificare',
  'procura',
  'notificari',
  'altceva',
]);

function feedbackText(value: unknown, max: number) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

// One feedback row per member and assembly; posting again updates it. This is
// private to the member and the admin team, never part of the public report.
export async function handleAssemblyFeedback(
  request: Request,
  getDb: () => Promise<Database> = getDatabase,
) {
  const db = await getDb();
  const member = await memberSession(db, request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId.trim() : '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const assembly = await db.query<{id: string; status: string}>(`
    SELECT id, status FROM assembly WHERE id = $1 LIMIT 1
  `, [assemblyId]);
  if (assembly.length === 0) return fail('Adunarea nu există.', 404);
  if (assembly[0]?.status !== 'past' && assembly[0]?.status !== 'today') {
    return fail('Feedbackul se trimite după adunare.');
  }

  const rating = typeof body.rating === 'number' ? Math.trunc(body.rating) : 0;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return fail('Alege o notă de la 1 la 5.');
  }

  const blocker = typeof body.blocker === 'string' ? body.blocker : 'niciunul';
  if (!feedbackBlockers.has(blocker)) return fail('Alege ce te-a blocat sau „Nimic”.');

  const existing = await db.query<{id: string}>(`
    SELECT id FROM assembly_feedback WHERE member_id = $1 AND assembly_id = $2 LIMIT 1
  `, [member.id, assemblyId]);

  const values = [
    rating,
    feedbackText(body.helped, 1000),
    blocker,
    feedbackText(body.blocked, 1000),
    feedbackText(body.comment, 2000),
    body.shareName === true,
  ] as const;

  if (existing[0]) {
    await db.query(`
      UPDATE assembly_feedback
      SET rating = $2, helped = $3, blocker = $4, blocked = $5, comment = $6,
          share_name = $7, updated_at = now()
      WHERE id = $1
    `, [existing[0].id, ...values]);
  } else {
    await db.query(`
      INSERT INTO assembly_feedback
        (id, assembly_id, member_id, rating, helped, blocker, blocked, comment, share_name, submitted_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())
    `, [`fb_${randomUUID()}`, assemblyId, member.id, ...values]);
  }

  return json({
    created: !existing[0],
    feedback: {
      assemblyId,
      rating,
      helped: values[1],
      blocker,
      blocked: values[3],
      comment: values[4],
      shareName: values[5],
    },
  });
}

async function getProxy(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);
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
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  if (!body) return failCode(request, 'invalid_request');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId : '';
  const holderName = typeof body.holderName === 'string' ? body.holderName.trim().slice(0, 100) : '';
  if (!assemblyId) return fail('Lipsește adunarea.');
  if (holderName.length < 2) return fail('Scrie numele mandatarului.');

  const assembly = await db.query<{id: string; proxy_deadline: string | null; date: string}>(`
    SELECT id, proxy_deadline, date FROM assembly WHERE id = $1 LIMIT 1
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

  const rows = await db.query<{id: string; prepared_at: string}>(`
    INSERT INTO proxy_form (id, member_id, assembly_id, holder_name, instructions, prepared_at)
    VALUES ($1, $2, $3, $4, $5, now())
    ON CONFLICT (member_id, assembly_id)
    DO UPDATE SET holder_name = EXCLUDED.holder_name,
                  instructions = EXCLUDED.instructions,
                  prepared_at = now()
    RETURNING id, prepared_at
  `, [`proxy_${randomUUID()}`, member.id, assemblyId, holderName, JSON.stringify(instructions)]);

  // EDI-46: the delivery tracker starts in `prepared`. It stores no signed file,
  // CNP or holder contact data, and follows the assembly's proxy deadline.
  const proxyFormId = rows[0]?.id;
  if (proxyFormId) {
    await db.query(`
      INSERT INTO proxy_delivery (proxy_form_id, member_id, assembly_id, state, prepared_at, expires_at)
      VALUES ($1, $2, $3, 'prepared', now(), $4)
      ON CONFLICT (proxy_form_id) DO NOTHING
    `, [proxyFormId, member.id, assemblyId, assembly[0]!.proxy_deadline ?? assembly[0]!.date]);
  }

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
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  if (!body) return failCode(request, 'invalid_request');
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
  if (!member) return unauthorized(request);

  const proposalId = new URL(request.url).searchParams.get('proposalId') ?? '';
  if (!proposalId) return fail('Lipsește propunerea.');

  await db.query('DELETE FROM backing WHERE proposal_id = $1 AND member_id = $2', [proposalId, member.id]);
  return json({proposalId, myBacking: false, backers: await backingCount(db, proposalId)});
}

function parseJsonValue<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return (value as T) ?? fallback;
}

function isoValue(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

// Audit rows must be useful to operators without keeping raw personal data.
// A salted hash of the member id lets us count events without linking them back.
function memberAuditRef(memberId: string) {
  return `member:${createHash('sha256').update(memberId).digest('hex').slice(0, 24)}`;
}

async function auditMemberEvent(
  db: Database,
  action: string,
  memberId: string,
  detail: Record<string, unknown>,
) {
  await db.query(`
    INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
    VALUES ($1, 'member-self', $2, 'member', $3, $4)
  `, [randomUUID(), action, memberAuditRef(memberId), JSON.stringify(detail)]);
}

export type MemberExportPayload = {
  format: 'quorum-member-export-v1';
  exportedAt: string;
  profile: {
    id: string;
    name: string | null;
    phone: string | null;
    language: string;
    createdAt: string | null;
    consentAt: string | null;
    consentVersion: string | null;
  };
  memberships: Array<{
    societyId: string;
    societyName: string;
    memberNumber: string | null;
    status: string;
    createdAt: string | null;
  }>;
  intentions: Array<{
    agendaItemId: string;
    agendaItemTitle: string;
    agendaItemOrder: number;
    assemblyId: string;
    assemblyTitle: string;
    assemblyDate: string | null;
    choice: string;
    updatedAt: string | null;
  }>;
  backings: Array<{
    proposalId: string;
    proposalTitle: string;
    societyName: string;
    named: boolean;
    createdAt: string | null;
  }>;
  proxyForms: Array<{
    assemblyId: string;
    assemblyTitle: string;
    assemblyDate: string | null;
    holderName: string;
    instructions: Record<string, string>;
    preparedAt: string | null;
  }>;
  esignRequests: Array<{
    assemblyId: string;
    assemblyTitle: string;
    type: string;
    provider: string;
    status: string;
    signatureLevel: string | null;
    createdAt: string | null;
    completedAt: string | null;
  }>;
};

// Everything here is scoped to one member id. No named backers, no other members'
// counts and no society documents are read.
export async function buildMemberExport(db: Database, member: MemberRow): Promise<MemberExportPayload> {
  const memberships = await db.query<{
    society_id: string;
    society_name: string;
    member_number: string | null;
    status: string;
    created_at: string;
  }>(`
    SELECT ms.society_id, s.name AS society_name, ms.member_number, ms.status, ms.created_at
    FROM membership ms
    JOIN society s ON s.id = ms.society_id
    WHERE ms.member_id = $1
    ORDER BY s.sort_order
  `, [member.id]);

  const intentions = await db.query<{
    agenda_item_id: string;
    agenda_item_title: string;
    order_index: number;
    assembly_id: string;
    assembly_title: string;
    assembly_date: string;
    choice: string;
    updated_at: string;
  }>(`
    SELECT vi.agenda_item_id, ai.title AS agenda_item_title, ai.order_index,
           a.id AS assembly_id, a.title AS assembly_title, a.date AS assembly_date,
           vi.choice, vi.updated_at
    FROM vote_intention vi
    JOIN agenda_item ai ON ai.id = vi.agenda_item_id
    JOIN assembly a ON a.id = ai.assembly_id
    WHERE vi.member_id = $1
    ORDER BY a.date, ai.order_index
  `, [member.id]);

  const backings = await db.query<{
    proposal_id: string;
    proposal_title: string;
    society_name: string;
    named: boolean;
    created_at: string;
  }>(`
    SELECT b.proposal_id, p.title AS proposal_title, s.name AS society_name,
           b.named, b.created_at
    FROM backing b
    JOIN proposal p ON p.id = b.proposal_id
    JOIN society s ON s.id = p.society_id
    WHERE b.member_id = $1
    ORDER BY b.created_at
  `, [member.id]);

  const proxyForms = await db.query<{
    assembly_id: string;
    assembly_title: string;
    assembly_date: string;
    holder_name: string;
    instructions: unknown;
    prepared_at: string;
  }>(`
    SELECT pf.assembly_id, a.title AS assembly_title, a.date AS assembly_date,
           pf.holder_name, pf.instructions, pf.prepared_at
    FROM proxy_form pf
    JOIN assembly a ON a.id = pf.assembly_id
    WHERE pf.member_id = $1
    ORDER BY a.date
  `, [member.id]);

  const esignRequests = await db.query<{
    assembly_id: string;
    assembly_title: string;
    type: string;
    provider: string;
    status: string;
    signature_level: string | null;
    created_at: string;
    completed_at: string | null;
  }>(`
    SELECT er.assembly_id, a.title AS assembly_title, er.type, er.provider,
           er.status, er.signature_level, er.created_at, er.completed_at
    FROM esign_request er
    JOIN assembly a ON a.id = er.assembly_id
    WHERE er.member_id = $1
    ORDER BY er.created_at
  `, [member.id]);

  return {
    format: 'quorum-member-export-v1',
    exportedAt: new Date().toISOString(),
    profile: {
      id: member.id,
      name: member.name,
      phone: member.phone,
      language: member.language,
      createdAt: isoValue(member.created_at),
      consentAt: isoValue(member.consent_at),
      consentVersion: member.consent_version,
    },
    memberships: memberships.map(row => ({
      societyId: row.society_id,
      societyName: row.society_name,
      memberNumber: row.member_number,
      status: row.status,
      createdAt: isoValue(row.created_at),
    })),
    intentions: intentions.map(row => ({
      agendaItemId: row.agenda_item_id,
      agendaItemTitle: row.agenda_item_title,
      agendaItemOrder: row.order_index,
      assemblyId: row.assembly_id,
      assemblyTitle: row.assembly_title,
      assemblyDate: isoValue(row.assembly_date),
      choice: row.choice,
      updatedAt: isoValue(row.updated_at),
    })),
    backings: backings.map(row => ({
      proposalId: row.proposal_id,
      proposalTitle: row.proposal_title,
      societyName: row.society_name,
      named: row.named,
      createdAt: isoValue(row.created_at),
    })),
    proxyForms: proxyForms.map(row => ({
      assemblyId: row.assembly_id,
      assemblyTitle: row.assembly_title,
      assemblyDate: isoValue(row.assembly_date),
      holderName: row.holder_name,
      instructions: parseJsonValue<Record<string, string>>(row.instructions, {}),
      preparedAt: isoValue(row.prepared_at),
    })),
    esignRequests: esignRequests.map(row => ({
      assemblyId: row.assembly_id,
      assemblyTitle: row.assembly_title,
      type: row.type,
      provider: row.provider,
      status: row.status,
      signatureLevel: row.signature_level,
      createdAt: isoValue(row.created_at),
      completedAt: isoValue(row.completed_at),
    })),
  };
}

export type DeletedAccountSummary = {
  member: number;
  memberships: number;
  intentions: number;
  backings: number;
  proxyForms: number;
  esignRequests: number;
  sessions: number;
  questions: number;
  feedback: number;
  events: number;
};

// One statement keeps the cascade atomic: deleting the member row removes
// memberships, intentions, backings, proxy forms, sessions, question logs,
// activation events and feedback through ON DELETE CASCADE, and nulls
// proposal.proposer_id. Counts are read from the same pre-delete snapshot.
export async function deleteMemberAccount(db: Database, memberId: string): Promise<DeletedAccountSummary> {
  const rows = await db.query<{
    member: number;
    memberships: number;
    intentions: number;
    backings: number;
    proxy_forms: number;
    esign_requests: number;
    sessions: number;
    questions: number;
    feedback: number;
    events: number;
  }>(`
    WITH counts AS (
      SELECT
        (SELECT count(*)::int FROM membership WHERE member_id = $1) AS memberships,
        (SELECT count(*)::int FROM vote_intention WHERE member_id = $1) AS intentions,
        (SELECT count(*)::int FROM backing WHERE member_id = $1) AS backings,
        (SELECT count(*)::int FROM proxy_form WHERE member_id = $1) AS proxy_forms,
        (SELECT count(*)::int FROM esign_request WHERE member_id = $1) AS esign_requests,
        (SELECT count(*)::int FROM member_session WHERE member_id = $1) AS sessions,
        (SELECT count(*)::int FROM question_log WHERE member_id = $1) AS questions,
        (SELECT count(*)::int FROM assembly_feedback WHERE member_id = $1) AS feedback,
        (SELECT count(*)::int FROM member_event WHERE member_id = $1) AS events
    ), removed AS (
      DELETE FROM member WHERE id = $1 RETURNING id
    )
    SELECT counts.*, (SELECT count(*)::int FROM removed) AS member FROM counts
  `, [memberId]);

  const row = rows[0];
  return {
    member: row?.member ?? 0,
    memberships: row?.memberships ?? 0,
    intentions: row?.intentions ?? 0,
    backings: row?.backings ?? 0,
    proxyForms: row?.proxy_forms ?? 0,
    esignRequests: row?.esign_requests ?? 0,
    sessions: row?.sessions ?? 0,
    questions: row?.questions ?? 0,
    feedback: row?.feedback ?? 0,
    events: row?.events ?? 0,
  };
}

async function exportAccount(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const payload = await buildMemberExport(db, member);
  await auditMemberEvent(db, 'member.data.export', member.id, {
    memberships: payload.memberships.length,
    intentions: payload.intentions.length,
    backings: payload.backings.length,
    proxyForms: payload.proxyForms.length,
    esignRequests: payload.esignRequests.length,
  });

  const filename = `quorum-datele-mele-${new Date().toISOString().slice(0, 10)}.json`;
  return json(payload, 200, {'Content-Disposition': `attachment; filename="${filename}"`});
}

async function deleteAccount(request: Request) {
  const db = await getDatabase();
  const member = await memberSession(db, request);
  if (!member) return unauthorized(request);

  const body = await readJson(request);
  const confirm = typeof body?.confirm === 'string' ? body.confirm.trim().toUpperCase() : '';
  if (!deleteConfirmations.includes(confirm)) {
    const language = requestLanguage(request);
    const word = language === 'en' ? 'DELETE' : language === 'hu' ? 'TÖRLÉS' : 'ȘTERGE';
    const template = language === 'en'
      ? `Type ${word} to confirm deletion.`
      : language === 'hu'
        ? `A törlés megerősítéséhez írd be: ${word}.`
        : `Scrie ${word} pentru a confirma ștergerea.`;
    return json({message: template, code: 'delete_confirmation'}, 400);
  }

  await deleteProofFilesFor(db, member.id);
  const deleted = await deleteMemberAccount(db, member.id);
  await auditMemberEvent(db, 'member.account.delete', member.id, {...deleted});
  return json(
    {ok: true, deleted},
    200,
    {'Set-Cookie': sessionCookieHeader('', 0)},
  );
}

export const memberApiRoutes = {
  '/api/societies': {GET: listSocieties},
  '/api/member/session': {GET: getSession, POST: startSession},
  '/api/member/logout': {POST: signOut},
  '/api/member/language': {POST: updateLanguage},
  '/api/member/memberships': {GET: getMemberships, POST: saveMemberships},
  '/api/member/intention': {PUT: setIntention, DELETE: clearIntention},
  '/api/member/agenda-view': {POST: (request: Request) => handleAgendaView(request)},
  '/api/member/event': {POST: (request: Request) => handleMemberEvent(request)},
  '/api/member/assembly-feedback': {POST: (request: Request) => handleAssemblyFeedback(request)},
  '/api/member/proxy': {GET: getProxy, PUT: saveProxy},
  '/api/member/backing': {PUT: setBacking, DELETE: clearBacking},
  '/api/member/export': {GET: exportAccount},
  '/api/member/account': {DELETE: deleteAccount},
};
