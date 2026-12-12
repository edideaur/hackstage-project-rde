import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {getRequestMember} from './member-api';

const noStore = {'Cache-Control': 'no-store'};

// The tracking model is deliberately small: a member prepares a proxy, signs and
// sends it themselves, and we only record their self-report plus the holder's
// one-time self-report. No signed file, CNP, contact data or raw token is stored.

export type ProxyDeliveryState = 'prepared' | 'sent_by_member' | 'holder_confirmed' | 'expired';

type DeliveryRow = {
  proxy_form_id: string;
  member_id: string;
  assembly_id: string;
  state: ProxyDeliveryState;
  prepared_at: string | Date;
  sent_at: string | Date | null;
  confirmed_at: string | Date | null;
  expires_at: string | Date;
  token_hash: string | null;
  token_created_at: string | Date | null;
  token_expires_at: string | Date | null;
  token_used_at: string | Date | null;
  holder_name: string;
  assembly_title: string;
  assembly_date: string | Date;
  assembly_status: string;
  society_name: string;
};

export type ProxyDeliveryView = {
  state: ProxyDeliveryState;
  preparedAt: string;
  sentAt: string | null;
  confirmedAt: string | null;
  expiresAt: string;
  hasActiveToken: boolean;
  tokenExpiresAt: string | null;
};

type ConfirmationInfo = {
  assemblyTitle: string;
  assemblyDate: string;
  societyName: string;
  holderName: string;
  expiresAt: string;
};

const tokenAttemptWindowMs = 10 * 60 * 1000;
const maxTokenAttempts = 10;
const tokenAttempts = new Map<string, {count: number; resetAt: number}>();

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, {status, headers: {...noStore, ...headers}});
}

function fail(message: string, status = 400) {
  return json({message}, status);
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function auditRef(proxyFormId: string) {
  return `proxy:${createHash('sha256').update(proxyFormId).digest('hex').slice(0, 24)}`;
}

function iso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function allowTokenAttempt(token: string) {
  const key = hashToken(token);
  const now = Date.now();
  const bucket = tokenAttempts.get(key);
  if (!bucket || bucket.resetAt <= now) {
    tokenAttempts.set(key, {count: 1, resetAt: now + tokenAttemptWindowMs});
    return {allowed: true, retryAfterMs: 0};
  }
  if (bucket.count >= maxTokenAttempts) {
    return {allowed: false, retryAfterMs: Math.max(bucket.resetAt - now, 1)};
  }
  bucket.count += 1;
  return {allowed: true, retryAfterMs: 0};
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

async function auditProxyEvent(
  db: Database,
  action: string,
  actor: string,
  proxyFormId: string,
  detail: Record<string, unknown>,
) {
  await db.query(`
    INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
    VALUES ($1, $2, $3, 'proxy_delivery', $4, $5)
  `, [randomUUID(), actor, action, auditRef(proxyFormId), JSON.stringify(detail)]);
}

async function expireLapsed(db: Database) {
  await db.query(`
    UPDATE proxy_delivery
    SET state = 'expired'
    WHERE state IN ('prepared', 'sent_by_member') AND expires_at <= now()
  `);
}

async function ensureDelivery(db: Database, memberId: string, assemblyId: string) {
  await db.query(`
    INSERT INTO proxy_delivery (proxy_form_id, member_id, assembly_id, state, prepared_at, expires_at)
    SELECT pf.id, pf.member_id, pf.assembly_id, 'prepared', pf.prepared_at,
           COALESCE(a.proxy_deadline, a.date)
    FROM proxy_form pf
    JOIN assembly a ON a.id = pf.assembly_id
    WHERE pf.member_id = $1 AND pf.assembly_id = $2
    ON CONFLICT (proxy_form_id) DO NOTHING
  `, [memberId, assemblyId]);
}

async function loadDelivery(db: Database, memberId: string, assemblyId: string) {
  await ensureDelivery(db, memberId, assemblyId);
  await expireLapsed(db);
  const rows = await db.query<DeliveryRow>(`
    SELECT pd.*, pf.holder_name, a.title AS assembly_title, a.date AS assembly_date,
           a.status AS assembly_status, s.name AS society_name
    FROM proxy_delivery pd
    JOIN proxy_form pf ON pf.id = pd.proxy_form_id
    JOIN assembly a ON a.id = pd.assembly_id
    JOIN society s ON s.id = a.society_id
    WHERE pd.member_id = $1 AND pd.assembly_id = $2
    LIMIT 1
  `, [memberId, assemblyId]);
  return rows[0] ?? null;
}

async function loadByToken(db: Database, token: string) {
  await expireLapsed(db);
  const rows = await db.query<DeliveryRow>(`
    SELECT pd.*, pf.holder_name, a.title AS assembly_title, a.date AS assembly_date,
           a.status AS assembly_status, s.name AS society_name
    FROM proxy_delivery pd
    JOIN proxy_form pf ON pf.id = pd.proxy_form_id
    JOIN assembly a ON a.id = pd.assembly_id
    JOIN society s ON s.id = a.society_id
    WHERE pd.token_hash = $1
    LIMIT 1
  `, [hashToken(token)]);
  return rows[0] ?? null;
}

function view(row: DeliveryRow): ProxyDeliveryView {
  const now = Date.now();
  const expiredByTime = new Date(row.expires_at).getTime() <= now;
  const state = row.state === 'expired' || (expiredByTime && row.state !== 'holder_confirmed')
    ? 'expired'
    : row.state;
  const tokenActive = state === 'sent_by_member'
    && row.token_hash !== null
    && row.token_used_at === null
    && row.token_expires_at !== null
    && new Date(row.token_expires_at).getTime() > now;
  return {
    state,
    preparedAt: iso(row.prepared_at) ?? new Date(0).toISOString(),
    sentAt: iso(row.sent_at),
    confirmedAt: iso(row.confirmed_at),
    expiresAt: iso(row.expires_at) ?? new Date(0).toISOString(),
    hasActiveToken: tokenActive,
    tokenExpiresAt: tokenActive ? iso(row.token_expires_at) : null,
  };
}

function info(row: DeliveryRow): ConfirmationInfo {
  return {
    assemblyTitle: row.assembly_title,
    assemblyDate: iso(row.assembly_date) ?? '',
    societyName: row.society_name,
    holderName: row.holder_name,
    expiresAt: iso(row.expires_at) ?? '',
  };
}

function unavailableRow(row: DeliveryRow | null): {status: number; message: string} | null {
  if (!row) {
    return {
      status: 404,
      message: 'Linkul de confirmare nu este valid. Verifică adresa sau cere un link nou membrului.',
    };
  }
  if (row.token_used_at !== null || row.state === 'holder_confirmed') {
    return {
      status: 410,
      message: 'Linkul a fost deja folosit. Confirmarea poate fi făcută o singură dată.',
    };
  }
  if (row.state === 'expired' || new Date(row.expires_at).getTime() <= Date.now()
    || (row.token_expires_at !== null && new Date(row.token_expires_at).getTime() <= Date.now())) {
    return {
      status: 410,
      message: 'Linkul a expirat. Confirmarea se poate face doar până la termenul procurii.',
    };
  }
  if (row.assembly_status === 'cancelled') {
    return {status: 410, message: 'Adunarea a fost anulată, deci linkul nu mai poate fi folosit.'};
  }
  if (row.state !== 'sent_by_member') {
    return {
      status: 409,
      message: 'Membrul nu a marcat încă procura ca trimisă. Cere-i să o trimită întâi.',
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Member routes
// ---------------------------------------------------------------------------

async function getStatus(request: Request) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);
  const assemblyId = new URL(request.url).searchParams.get('assemblyId') ?? '';
  if (!assemblyId) return fail('Lipsește adunarea.');
  const row = await loadDelivery(db, member.id, assemblyId);
  return json({delivery: row ? view(row) : null});
}

async function markSent(request: Request) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId.trim() : '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const row = await loadDelivery(db, member.id, assemblyId);
  if (!row) return fail('Pregătește mai întâi procura.', 404);
  if (row.assembly_status === 'cancelled') return fail('Adunarea a fost anulată.', 409);
  if (row.state === 'expired') return fail('Termenul procurii a trecut. Nu mai poți marca trimiterea.', 409);
  if (row.state === 'holder_confirmed') return fail('Mandatarul a confirmat deja procura.', 409);
  if (row.state !== 'prepared') return fail('Ai marcat deja că ai trimis procura.', 409);

  const updated = await db.query<{sent_at: string | Date}>(
    'UPDATE proxy_delivery SET state = $2, sent_at = now() WHERE proxy_form_id = $1 AND state = $3 RETURNING sent_at',
    [row.proxy_form_id, 'sent_by_member', 'prepared'],
  );
  if (updated.length === 0) return fail('Procura nu a putut fi marcată ca trimisă.', 409);

  const fresh = await loadDelivery(db, member.id, assemblyId);
  await auditProxyEvent(db, 'proxy.sent', 'member-self', row.proxy_form_id, {
    assemblyId,
    sentAt: iso(updated[0]!.sent_at),
  });
  return json({delivery: fresh ? view(fresh) : null});
}

async function createHolderToken(request: Request) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId.trim() : '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const row = await loadDelivery(db, member.id, assemblyId);
  if (!row) return fail('Pregătește mai întâi procura.', 404);
  if (row.assembly_status === 'cancelled') return fail('Adunarea a fost anulată.', 409);
  if (row.state === 'expired') return fail('Termenul procurii a trecut. Nu mai poți crea un link.', 409);
  if (row.state === 'holder_confirmed') return fail('Mandatarul a confirmat deja procura.', 409);
  if (row.state === 'prepared') return fail('Marchează mai întâi că ai trimis procura.', 409);

  const token = randomBytes(32).toString('base64url');
  const updated = await db.query<{token_expires_at: string | Date}>(
    `UPDATE proxy_delivery
     SET token_hash = $2, token_created_at = now(), token_expires_at = expires_at,
         token_used_at = NULL
     WHERE proxy_form_id = $1 AND state = $3
     RETURNING token_expires_at`,
    [row.proxy_form_id, hashToken(token), 'sent_by_member'],
  );
  if (updated.length === 0) return fail('Linkul de confirmare nu a putut fi creat.', 409);

  const expiresAt = iso(updated[0]!.token_expires_at) ?? iso(row.expires_at) ?? '';
  const fresh = await loadDelivery(db, member.id, assemblyId);
  await auditProxyEvent(db, 'proxy.holder_token.created', 'member-self', row.proxy_form_id, {
    assemblyId,
    tokenExpiresAt: expiresAt,
  });
  return json({
    token,
    path: `/proxy/confirm?token=${encodeURIComponent(token)}`,
    expiresAt,
    delivery: fresh ? view(fresh) : null,
  });
}

// ---------------------------------------------------------------------------
// Public confirmation routes
// ---------------------------------------------------------------------------

function tokenFrom(request: Request, body?: Record<string, unknown> | null) {
  const query = new URL(request.url).searchParams.get('token');
  const raw = query ?? (typeof body?.token === 'string' ? body.token : '');
  return raw.trim();
}

async function explainConfirmation(request: Request) {
  const token = tokenFrom(request);
  if (!token) return fail('Lipsește tokenul de confirmare.');
  if (token.length < 20 || token.length > 200) {
    return fail('Linkul de confirmare nu este valid. Verifică adresa sau cere un link nou membrului.', 404);
  }
  const limited = allowTokenAttempt(token);
  if (!limited.allowed) {
    return json({message: 'Prea multe încercări. Încearcă din nou mai târziu.'}, 429, {
      'Retry-After': String(Math.ceil(limited.retryAfterMs / 1000)),
    });
  }

  const db = await getDatabase();
  const row = await loadByToken(db, token);
  const blocked = unavailableRow(row);
  if (blocked) return fail(blocked.message, blocked.status);
  return json({confirmation: info(row!)});
}

async function confirmHolding(request: Request) {
  const body = await readJson(request);
  const token = tokenFrom(request, body);
  if (!token) return fail('Lipsește tokenul de confirmare.');
  if (token.length < 20 || token.length > 200) {
    return fail('Linkul de confirmare nu este valid. Verifică adresa sau cere un link nou membrului.', 404);
  }
  const limited = allowTokenAttempt(token);
  if (!limited.allowed) {
    return json({message: 'Prea multe încercări. Încearcă din nou mai târziu.'}, 429, {
      'Retry-After': String(Math.ceil(limited.retryAfterMs / 1000)),
    });
  }

  const db = await getDatabase();
  const row = await loadByToken(db, token);
  const blocked = unavailableRow(row);
  if (blocked) return fail(blocked.message, blocked.status);

  const updated = await db.query<{confirmed_at: string | Date}>(
    `UPDATE proxy_delivery
     SET state = 'holder_confirmed', confirmed_at = now(), token_used_at = now(),
         confirmation_method = 'holder_token'
     WHERE proxy_form_id = $1 AND state = 'sent_by_member'
       AND token_hash = $2 AND token_used_at IS NULL AND expires_at > now()
     RETURNING confirmed_at`,
    [row!.proxy_form_id, hashToken(token)],
  );
  if (updated.length === 0) {
    return fail('Linkul a fost deja folosit sau a expirat. Confirmarea nu a fost înregistrată.', 410);
  }

  // The audit row never names the holder, the member or the token. It only says
  // that a one-time link was used for this proxy record.
  await auditProxyEvent(db, 'proxy.holder_confirmed', 'holder-self', row!.proxy_form_id, {
    assemblyId: row!.assembly_id,
    method: 'holder_token',
    confirmedAt: iso(updated[0]!.confirmed_at),
  });
  return json({
    ok: true,
    confirmedAt: iso(updated[0]!.confirmed_at),
    confirmation: info(row!),
  });
}

export const proxyDeliveryRoutes = {
  '/api/member/proxy/status': {GET: getStatus},
  '/api/member/proxy/sent': {POST: markSent},
  '/api/member/proxy/holder-token': {POST: createHolderToken},
  '/api/proxy/confirm': {GET: explainConfirmation, POST: confirmHolding},
};
