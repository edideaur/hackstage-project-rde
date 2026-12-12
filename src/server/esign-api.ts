import {randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {
  applyWebhookEvent,
  auditEsign,
  auditIpHash,
  createSigningRequest,
  EsignProviderError,
  insertEsignRequest,
  latestEsignRequest,
  readEsignConfig,
  verifyWebhook,
  type EsignRequestRow,
} from './esign';
import {buildUnsignedProxyPdf} from './esign-pdf';
import type {IpServer} from './audit';
import {getRequestMember} from './member-api';

// EDI-53 endpoints. Quorum never receives the signed document: the member is sent
// to the provider, and the provider reports only a status back to the webhook.

const noStore = {'Cache-Control': 'no-store'};

export const esignFallbackMessage =
  'Semnarea electronică nu este configurată. Descarcă procura, semneaz-o cu pixul și trimite-o mandatarului până la termen. Quorum nu primește documentul semnat.';

const fallbackSteps = [
  'Printează procura sau salveaz-o ca PDF din fereastra de tipărire.',
  'Semneaz-o cu pixul, în original, pe ultima pagină.',
  'Trimite-o mandatarului până la termenul societății și păstrează o copie.',
];

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function fail(message: string, status = 400, extra: Record<string, unknown> = {}) {
  return json({message, ...extra}, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function proxyInstructions(value: unknown): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, choice] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof choice === 'string' && (choice === 'for' || choice === 'against' || choice === 'abstain')) {
        result[key] = choice;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function publicRequest(row: EsignRequestRow | null) {
  if (!row) return null;
  return {
    status: row.status,
    provider: row.provider,
    signatureLevel: row.signature_level,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    completedAt: row.completed_at
      ? (row.completed_at instanceof Date ? row.completed_at.toISOString() : row.completed_at)
      : null,
  };
}

async function getProxyEsign(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const assemblyId = new URL(request.url).searchParams.get('assemblyId') ?? '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const db = await getDatabase();
  const config = readEsignConfig();
  const row = await latestEsignRequest(db, member.id, assemblyId, 'proxy');

  return json({
    configured: config !== null,
    provider: config?.provider ?? null,
    mock: config?.mock ?? false,
    request: publicRequest(row),
    ...(config ? {} : {message: esignFallbackMessage, fallbackSteps}),
  });
}

async function requestProxyEsign(request: Request, server?: IpServer | null) {
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);

  const config = readEsignConfig();
  if (!config) {
    // The print-and-sign path is not a degraded mode: it is the default and stays
    // fully usable. This response gives the UI the exact Romanian copy to show.
    return fail(esignFallbackMessage, 503, {
      code: 'esign_unconfigured',
      fallbackSteps,
    });
  }

  const body = await readJson(request);
  if (!body) return fail('Cererea nu este validă.');
  const assemblyId = typeof body.assemblyId === 'string' ? body.assemblyId.trim() : '';
  if (!assemblyId) return fail('Lipsește adunarea.');

  const db = await getDatabase();
  const assemblies = await db.query<{
    id: string;
    title: string;
    date: string | Date;
    place: string;
    proxy_deadline: string | Date | null;
    society: string;
  }>(`
    SELECT a.id, a.title, a.date, a.place, a.proxy_deadline, s.name AS society
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    WHERE a.id = $1
    LIMIT 1
  `, [assemblyId]);
  const assembly = assemblies[0];
  if (!assembly) return fail('Adunarea nu există.', 404);

  const existing = await latestEsignRequest(db, member.id, assemblyId, 'proxy');
  if (existing?.status === 'signed_by_member') {
    return fail('Ai semnat deja electronic procura pentru această adunare. Trimite documentul mandatarului.', 409, {
      code: 'esign_already_signed',
      request: publicRequest(existing),
    });
  }

  const preparedRows = await db.query<{holder_name: string; instructions: unknown}>(`
    SELECT holder_name, instructions FROM proxy_form
    WHERE member_id = $1 AND assembly_id = $2
    LIMIT 1
  `, [member.id, assemblyId]);
  const prepared = preparedRows[0] ?? null;
  const instructions = proxyInstructions(prepared?.instructions);

  const items = await db.query<{
    id: string;
    order_index: number;
    title: string;
  }>(`
    SELECT id, order_index, title FROM agenda_item
    WHERE assembly_id = $1 AND status = 'approved'
    ORDER BY order_index
  `, [assemblyId]);

  // The PDF is built in memory, streamed to the provider, and then dropped. No
  // column in esign_request (or anywhere else) holds document bytes.
  const pdf = buildUnsignedProxyPdf({
    society: assembly.society,
    assemblyTitle: assembly.title,
    assemblyDate: assembly.date instanceof Date ? assembly.date.toISOString() : assembly.date,
    place: assembly.place,
    proxyDeadline: assembly.proxy_deadline
      ? (assembly.proxy_deadline instanceof Date ? assembly.proxy_deadline.toISOString() : assembly.proxy_deadline)
      : null,
    memberName: member.name,
    holderName: prepared?.holder_name ?? null,
    instructions: items.map(item => ({
      order: item.order_index,
      title: item.title,
      choice: instructions[item.id] ?? null,
    })),
  });

  const ipHash = auditIpHash(request, server);
  let signing;
  try {
    signing = await createSigningRequest({
      memberId: member.id,
      documentType: 'proxy',
      assemblyId,
      pdf,
      fileName: 'procura-model-orientativ.pdf',
      title: `Procura - ${assembly.society}`,
    }, {config});
  } catch (error) {
    const code = error instanceof EsignProviderError ? error.code : 'provider_error';
    console.warn(`[esign] signing request failed: ${code}`);
    await auditFailure({
      memberId: member.id,
      assemblyId,
      provider: config.provider,
      ipHash,
      stage: 'create',
      reason: code,
    }).catch(auditError => console.warn('[esign] audit failed', auditError));
    return fail(
      'Furnizorul de semnare electronică nu a răspuns. Încearcă din nou sau folosește procura tipărită, pe care o semnezi și o trimiți mandatarului.',
      502,
      {code: 'esign_provider_failed'},
    );
  }

  const row = await insertEsignRequest(db, {
    memberId: member.id,
    type: 'proxy',
    assemblyId,
    provider: signing.provider,
    requestId: signing.requestId,
    status: 'signing_requested',
  });

  await auditEsign(row, {actor: 'member-self', ipHash}).catch(auditError => {
    console.warn('[esign] audit failed', auditError);
  });

  return json({
    provider: signing.provider,
    requestId: signing.requestId,
    signingUrl: signing.signingUrl,
    mock: config.mock,
    request: publicRequest(row),
  });
}

async function auditFailure(
  input: {
    memberId: string;
    assemblyId: string;
    provider: string;
    ipHash: string | null;
    stage: string;
    reason: string;
  },
) {
  const row: EsignRequestRow = {
    id: `esr_attempt_${randomUUID()}`,
    member_id: input.memberId,
    type: 'proxy',
    assembly_id: input.assemblyId,
    provider: input.provider,
    request_id: '',
    status: 'failed',
    signature_level: null,
    created_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  };
  await auditEsign(row, {
    actor: 'member-self',
    ipHash: input.ipHash,
    detail: {stage: input.stage, reason: input.reason},
  });
}

async function esignWebhook(request: Request, server?: IpServer | null) {
  const config = readEsignConfig();
  if (!config) return fail('Webhook-ul de semnare electronică nu este configurat.', 503);

  const verification = await verifyWebhook(request, config);
  if (!verification.ok) {
    if (verification.reason === 'missing_signature' || verification.reason === 'invalid_signature') {
      return fail('Semnătură webhook lipsă sau invalidă.', 401);
    }
    return fail('Webhook invalid.', 400);
  }

  const db = await getDatabase();
  const result = await applyWebhookEvent(db, verification.event);
  if (!result.row) return fail('Cererea de semnare nu există.', 404);

  if (result.changed) {
    try {
      await auditEsign(result.row, {
        actor: `esign:${result.row.provider}`.slice(0, 200),
        ipHash: auditIpHash(request, server),
      });
    } catch (error) {
      // The status update is the source of truth; a failed audit must not make the
      // provider retry a result we already stored.
      console.warn('[esign] audit failed', error);
    }
  }

  return json({ok: true, duplicate: !result.changed});
}

export const esignApiRoutes = {
  '/api/member/esign/proxy': {GET: getProxyEsign, POST: requestProxyEsign},
  '/api/esign/webhook': {POST: esignWebhook},
};
