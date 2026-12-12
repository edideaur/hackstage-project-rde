// Provider-agnostic e-signature adapter (EDI-53).
//
// Quorum is not a qualified trust service and never stores a signed document.
// We stream the unsigned PDF to a configured provider (or a local mock), keep a
// small hand-off row, and accept provider callbacks only when they carry a valid
// HMAC signature. The real provider path is a generic HTTP gateway contract so a
// qualified provider (certSIGN, Trans Sped, Evrotrust, …) can be wired without
// changing the app; see docs/esign.md.

import {createHash, createHmac, randomUUID, timingSafeEqual} from 'node:crypto';
import {hashIp, logAudit, type IpServer} from './audit';
import type {Database} from './db';

export const esignDocumentTypes = ['proxy', 'ballot'] as const;
export type EsignDocumentType = (typeof esignDocumentTypes)[number];

export const esignStatuses = ['signing_requested', 'signed_by_member', 'failed'] as const;
export type EsignStatus = (typeof esignStatuses)[number];

export const esignSignatureLevels = ['simple', 'advanced', 'qualified'] as const;
export type EsignSignatureLevel = (typeof esignSignatureLevels)[number];

export type EsignConfig = {
  provider: string;
  apiUrl: string;
  apiKey: string;
  webhookSecret: string;
  mock: boolean;
};

export type SigningRequestInput = {
  memberId: string;
  documentType: EsignDocumentType;
  assemblyId: string;
  pdf: Uint8Array;
  fileName?: string;
  title?: string;
};

export type SigningRequestResult = {
  provider: string;
  requestId: string;
  signingUrl: string;
};

export type EsignProviderAdapter = {
  name: string;
  mock: boolean;
  createSigningRequest: (input: SigningRequestInput) => Promise<SigningRequestResult>;
};

export class EsignProviderError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, options: {code?: string; retryable?: boolean} = {}) {
    super(message);
    this.name = 'EsignProviderError';
    this.code = options.code ?? 'provider_error';
    this.retryable = options.retryable ?? false;
  }
}

function envValue(env: Record<string, string | undefined>, name: string) {
  return env[name]?.trim() || '';
}

export function isEsignSignatureLevel(value: unknown): value is EsignSignatureLevel {
  return typeof value === 'string' && (esignSignatureLevels as readonly string[]).includes(value);
}

export function isEsignDocumentType(value: unknown): value is EsignDocumentType {
  return typeof value === 'string' && (esignDocumentTypes as readonly string[]).includes(value);
}

// Unconfigured is the normal state in this build: no provider account exists yet.
// The mock is explicitly opt-in and is refused in production.
export function readEsignConfig(env: Record<string, string | undefined> = Bun.env): EsignConfig | null {
  const mock = env.ESIGN_MOCK === '1';
  const provider = envValue(env, 'ESIGN_PROVIDER');
  const webhookSecret = envValue(env, 'ESIGN_WEBHOOK_SECRET');
  const apiUrl = envValue(env, 'ESIGN_API_URL');
  const apiKey = envValue(env, 'ESIGN_API_KEY');

  if (mock) {
    if (env.NODE_ENV === 'production') return null;
    return {
      provider: provider || 'mock',
      apiUrl: '',
      apiKey: '',
      webhookSecret: webhookSecret || 'quorum-local-esign-mock-secret',
      mock: true,
    };
  }

  if (!provider || !apiUrl || !apiKey || !webhookSecret) return null;
  try {
    const url = new URL(apiUrl);
    if (url.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && url.protocol === 'http:')) return null;
  } catch {
    return null;
  }
  return {provider, apiUrl, apiKey, webhookSecret, mock: false};
}

function providerBaseUrl() {
  const base = Bun.env.APP_URL?.trim() || Bun.env.BETTER_AUTH_URL?.trim() || 'http://localhost:3000';
  return base.replace(/\/+$/, '');
}

export function createMockEsignProvider(options: {provider?: string; baseUrl?: string} = {}): EsignProviderAdapter {
  const name = options.provider || 'mock';
  const base = (options.baseUrl || 'https://mock.esign.invalid').replace(/\/+$/, '');
  return {
    name,
    mock: true,
    async createSigningRequest(input) {
      const requestId = `esr_mock_${randomUUID()}`;
      return {
        provider: name,
        requestId,
        signingUrl: `${base}/semnare/${encodeURIComponent(requestId)}?tip=${input.documentType}`,
      };
    },
  };
}

function idempotencyKey(input: SigningRequestInput) {
  // Identical documents for the same member/assembly/type reuse the provider's
  // idempotency key. A changed proxy content produces a new key and a new request.
  const digest = createHash('sha256')
    .update(input.memberId)
    .update('|')
    .update(input.documentType)
    .update('|')
    .update(input.assemblyId)
    .update('|')
    .update(input.pdf)
    .digest('hex');
  return `quorum-${digest.slice(0, 40)}`;
}

export function createHttpEsignProvider(options: {
  provider: string;
  apiUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): EsignProviderAdapter {
  const baseUrl = options.apiUrl.replace(/\/+$/, '');
  const doFetch = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;

  return {
    name: options.provider,
    mock: false,
    async createSigningRequest(input) {
      const form = new FormData();
      form.set('external_reference', esignMemberRef(input.memberId));
      form.set('document_type', input.documentType);
      form.set('assembly_id', input.assemblyId);
      form.set('title', input.title ?? 'Procura');
      form.set('file', new Blob([new Uint8Array(input.pdf)], {type: 'application/pdf'}),
        input.fileName ?? 'procura-model-orientativ.pdf');

      let response: Response;
      try {
        // One attempt. Retrying a POST after a timeout could create a second
        // signing request, so the route reports the failure and the member can
        // either retry deliberately or use the printed fallback.
        response = await doFetch(`${baseUrl}/signing-requests`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Idempotency-Key': idempotencyKey(input),
          },
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new EsignProviderError(timedOut ? 'provider_timeout' : `provider_unreachable: ${message}`, {
          code: timedOut ? 'provider_timeout' : 'provider_unreachable',
          // Never retry automatically: the request may already exist at the provider.
          retryable: false,
        });
      }

      if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 200);
        throw new EsignProviderError(`provider ${response.status}: ${detail}`, {
          code: `provider_${response.status}`,
          retryable: false,
        });
      }

      const payload = await response.json().catch(() => null) as {id?: unknown; signingUrl?: unknown} | null;
      if (!payload || typeof payload.id !== 'string' || !payload.id.trim()) {
        throw new EsignProviderError('provider returned no request id', {code: 'provider_invalid_response'});
      }
      if (typeof payload.signingUrl !== 'string') {
        throw new EsignProviderError('provider returned no signing URL', {code: 'provider_invalid_response'});
      }
      let signingUrl: URL;
      try {
        signingUrl = new URL(payload.signingUrl);
      } catch {
        throw new EsignProviderError('provider returned an invalid signing URL', {code: 'provider_invalid_response'});
      }
      if (signingUrl.protocol !== 'https:' && signingUrl.protocol !== 'http:') {
        throw new EsignProviderError('provider returned an invalid signing URL', {code: 'provider_invalid_response'});
      }
      return {
        provider: options.provider,
        requestId: payload.id.trim().slice(0, 200),
        signingUrl: signingUrl.toString(),
      };
    },
  };
}

export function esignProvider(
  config: EsignConfig,
  options: {fetchImpl?: typeof fetch; mockBaseUrl?: string; timeoutMs?: number} = {},
): EsignProviderAdapter {
  return config.mock
    ? createMockEsignProvider({provider: config.provider, baseUrl: options.mockBaseUrl ?? providerBaseUrl()})
    : createHttpEsignProvider({
        provider: config.provider,
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        fetchImpl: options.fetchImpl,
        timeoutMs: options.timeoutMs,
      });
}

export async function createSigningRequest(
  input: SigningRequestInput,
  options: {config?: EsignConfig | null; provider?: EsignProviderAdapter} = {},
): Promise<SigningRequestResult> {
  const config = options.config === undefined ? readEsignConfig() : options.config;
  if (!config && !options.provider) {
    throw new EsignProviderError('e-signature provider is not configured', {code: 'esign_unconfigured'});
  }
  const provider = options.provider ?? esignProvider(config!);
  const result = await provider.createSigningRequest(input);
  return {provider: result.provider || provider.name, requestId: result.requestId, signingUrl: result.signingUrl};
}

// ---------------------------------------------------------------- webhook

export type EsignWebhookEvent = {
  requestId: string;
  status: Extract<EsignStatus, 'signed_by_member' | 'failed'>;
  signatureLevel: EsignSignatureLevel | null;
  completedAt: Date;
  reason: string | null;
};

export type WebhookVerification =
  | {ok: true; event: EsignWebhookEvent}
  | {ok: false; reason: 'unconfigured' | 'missing_signature' | 'invalid_signature' | 'invalid_payload'};

const maxWebhookBytes = 64 * 1024;

export function esignWebhookSignature(secret: string, body: string) {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function signatureHeader(request: Request) {
  return request.headers.get('x-esign-signature')
    ?? request.headers.get('x-quorum-esign-signature')
    ?? request.headers.get('x-signature');
}

function validSignature(secret: string, body: string, header: string) {
  const encoded = header.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(encoded)) return false;
  const given = Buffer.from(encoded, 'hex');
  const expected = createHmac('sha256', secret).update(body).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function verifyWebhook(
  request: Request,
  config: EsignConfig | null = readEsignConfig(),
): Promise<WebhookVerification> {
  if (!config) return {ok: false, reason: 'unconfigured'};

  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxWebhookBytes) return {ok: false, reason: 'invalid_payload'};

  const header = signatureHeader(request);
  if (!header) return {ok: false, reason: 'missing_signature'};

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return {ok: false, reason: 'invalid_payload'};
  }
  if (raw.length > maxWebhookBytes || !validSignature(config.webhookSecret, raw, header)) {
    return {ok: false, reason: 'invalid_signature'};
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {ok: false, reason: 'invalid_payload'};
    payload = parsed as Record<string, unknown>;
  } catch {
    return {ok: false, reason: 'invalid_payload'};
  }

  const event = payload.event;
  const requestId = typeof payload.requestId === 'string' ? payload.requestId.trim().slice(0, 200) : '';
  if (!requestId) return {ok: false, reason: 'invalid_payload'};
  if (event !== 'signed' && event !== 'failed') return {ok: false, reason: 'invalid_payload'};

  const completedAt = typeof payload.completedAt === 'string' && !Number.isNaN(Date.parse(payload.completedAt))
    ? new Date(payload.completedAt)
    : new Date();
  const signatureLevel = event === 'signed' && isEsignSignatureLevel(payload.signatureLevel)
    ? payload.signatureLevel
    : null;
  const reason = typeof payload.reason === 'string' ? payload.reason.slice(0, 200) : null;

  return {
    ok: true,
    event: {
      requestId,
      status: event === 'signed' ? 'signed_by_member' : 'failed',
      signatureLevel,
      completedAt,
      reason,
    },
  };
}

// ---------------------------------------------------------------- storage

export type EsignRequestRow = {
  id: string;
  member_id: string;
  type: EsignDocumentType;
  assembly_id: string;
  provider: string;
  request_id: string;
  status: EsignStatus;
  signature_level: EsignSignatureLevel | null;
  created_at: string | Date;
  completed_at: string | Date | null;
};

const requestColumns = `
  id, member_id, type, assembly_id, provider, request_id, status, signature_level, created_at, completed_at
`;

export function esignMemberRef(memberId: string) {
  return `member:${createHash('sha256').update(memberId).digest('hex').slice(0, 24)}`;
}

export async function insertEsignRequest(
  db: Database,
  input: {
    memberId: string;
    type: EsignDocumentType;
    assemblyId: string;
    provider: string;
    requestId: string;
    status?: EsignStatus;
  },
): Promise<EsignRequestRow> {
  const rows = await db.query<EsignRequestRow>(`
    INSERT INTO esign_request (id, member_id, type, assembly_id, provider, request_id, status, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, now())
    ON CONFLICT (request_id) DO NOTHING
    RETURNING ${requestColumns}
  `, [
    `esr_${randomUUID()}`,
    input.memberId,
    input.type,
    input.assemblyId,
    input.provider,
    input.requestId,
    input.status ?? 'signing_requested',
  ]);
  if (rows[0]) return rows[0];
  const existing = await db.query<EsignRequestRow>(
    `SELECT ${requestColumns} FROM esign_request WHERE request_id = $1 LIMIT 1`,
    [input.requestId],
  );
  if (!existing[0]) throw new Error('could not store the e-signature request');
  return existing[0];
}

export async function latestEsignRequest(
  db: Database,
  memberId: string,
  assemblyId: string,
  type: EsignDocumentType,
): Promise<EsignRequestRow | null> {
  const rows = await db.query<EsignRequestRow>(`
    SELECT ${requestColumns} FROM esign_request
    WHERE member_id = $1 AND assembly_id = $2 AND type = $3
    ORDER BY created_at DESC
    LIMIT 1
  `, [memberId, assemblyId, type]);
  return rows[0] ?? null;
}

export async function applyWebhookEvent(
  db: Database,
  event: EsignWebhookEvent,
): Promise<{row: EsignRequestRow | null; changed: boolean; previousStatus: EsignStatus | null}> {
  const rows = await db.query<EsignRequestRow>(
    `SELECT ${requestColumns} FROM esign_request WHERE request_id = $1 LIMIT 1`,
    [event.requestId],
  );
  const row = rows[0];
  if (!row) return {row: null, changed: false, previousStatus: null};

  // A member's signed status is terminal: a late or replayed failure must never
  // downgrade it. A late success may upgrade an earlier failure.
  if (row.status === event.status) return {row, changed: false, previousStatus: row.status};
  if (row.status === 'signed_by_member') return {row, changed: false, previousStatus: row.status};

  const updated = await db.query<EsignRequestRow>(`
    UPDATE esign_request
    SET status = $2,
        signature_level = CASE WHEN $2 = 'signed_by_member' THEN $3 ELSE signature_level END,
        completed_at = $4::timestamptz
    WHERE request_id = $1
    RETURNING ${requestColumns}
  `, [event.requestId, event.status, event.signatureLevel, event.completedAt.toISOString()]);
  return {row: updated[0] ?? null, changed: true, previousStatus: row.status};
}

// ---------------------------------------------------------------- audit

export type EsignAuditAction =
  | 'proxy.esign.requested'
  | 'proxy.esign.signed'
  | 'proxy.esign.failed'
  | 'ballot.esign.requested'
  | 'ballot.esign.signed'
  | 'ballot.esign.failed';

export function esignAuditAction(
  row: Pick<EsignRequestRow, 'type' | 'status'>,
): EsignAuditAction {
  const suffix = row.status === 'signing_requested'
    ? 'requested'
    : row.status === 'signed_by_member' ? 'signed' : 'failed';
  return `${row.type}.esign.${suffix}` as EsignAuditAction;
}

export async function auditEsign(
  row: EsignRequestRow,
  options: {
    action?: EsignAuditAction;
    actor?: string;
    ipHash?: string | null;
    detail?: Record<string, unknown>;
  } = {},
) {
  await logAudit({
    actor: options.actor ?? 'member-self',
    action: options.action ?? esignAuditAction(row),
    objectType: 'member',
    objectId: esignMemberRef(row.member_id),
    ipHash: options.ipHash ?? null,
    detail: {
      requestRef: row.id,
      documentType: row.type,
      assemblyId: row.assembly_id,
      provider: row.provider,
      status: row.status,
      ...(row.signature_level ? {signatureLevel: row.signature_level} : {}),
      ...(options.detail ?? {}),
    },
  });
}

// Routes receive Bun's server as the second argument, so a direct handler call
// (tests) falls back to the hashed proxy header used by the rest of the app.
export function auditIpHash(request: Request, server?: IpServer | null) {
  const address = server?.requestIP(request)?.address
    ?? request.headers.get('x-quorum-auth-ip')?.split(',')[0]?.trim()
    ?? null;
  return hashIp(address);
}
