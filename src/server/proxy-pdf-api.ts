import {randomUUID} from 'node:crypto';
import {getDatabase} from './db';
import {getRequestMember} from './member-api';
import {cleanText, maxAgendaItems, renderProxyPdf, type VoteChoice} from './proxy-pdf';

const noStore = {'Cache-Control': 'no-store'};
const maxHolderNameLength = 100;
const choices = new Set(['for', 'against', 'abstain', 'none']);

// A member has no reason to generate dozens of proxies per hour. The bucket is
// per member and in memory only: nothing extra is written for rate limiting.
const rateWindowMs = 60 * 60 * 1000;
const maxPdfsPerWindow = 20;
const rateBuckets = new Map<string, {count: number; resetAt: number}>();

function allowPdf(memberId: string) {
  const now = Date.now();
  const bucket = rateBuckets.get(memberId);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(memberId, {count: 1, resetAt: now + rateWindowMs});
    return true;
  }
  if (bucket.count >= maxPdfsPerWindow) return false;
  bucket.count += 1;
  return true;
}

function fail(message: string, status = 400) {
  return Response.json({message}, {status, headers: noStore});
}

type ValidRequest = {
  assemblyId: string;
  society: string;
  holderName: string;
  instructions: Record<string, VoteChoice | 'none'>;
  keepCopy: boolean;
};

/** Returns the cleaned request, or a Romanian error message. */
export function validateProxyPdfRequest(body: unknown): ValidRequest | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Cererea nu este validă.';
  const raw = body as Record<string, unknown>;

  if (typeof raw.assemblyId !== 'string' || !raw.assemblyId || raw.assemblyId.length > 100) {
    return 'Lipsește adunarea.';
  }
  if (raw.society !== undefined && (typeof raw.society !== 'string' || raw.society.length > 100)) {
    return 'Societatea nu este validă.';
  }
  if (typeof raw.holderName !== 'string') return 'Scrie numele mandatarului.';
  const holderName = cleanText(raw.holderName);
  if (holderName.length < 2) return 'Scrie numele mandatarului.';
  if (holderName.length > maxHolderNameLength) {
    return `Numele mandatarului poate avea cel mult ${maxHolderNameLength} de caractere.`;
  }
  if (raw.keepCopy !== undefined && typeof raw.keepCopy !== 'boolean') return 'Cererea nu este validă.';

  const rawInstructions = raw.instructions ?? {};
  if (typeof rawInstructions !== 'object' || Array.isArray(rawInstructions) || rawInstructions === null) {
    return 'Instrucțiunile de vot nu sunt valide.';
  }
  const entries = Object.entries(rawInstructions as Record<string, unknown>);
  if (entries.length > 200) return 'Instrucțiunile de vot nu sunt valide.';
  const instructions: Record<string, VoteChoice | 'none'> = {};
  for (const [itemId, choice] of entries) {
    if (itemId.length > 100 || typeof choice !== 'string' || !choices.has(choice)) {
      return 'Instrucțiunile de vot nu sunt valide.';
    }
    instructions[itemId] = choice as VoteChoice | 'none';
  }

  return {
    assemblyId: raw.assemblyId,
    society: typeof raw.society === 'string' ? raw.society.trim() : '',
    holderName,
    instructions,
    keepCopy: raw.keepCopy === true,
  };
}

function fileName(societyId: string, date: string | Date) {
  const day = new Date(date).toISOString().slice(0, 10);
  const slug = societyId.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40) || 'societate';
  return `procura-${slug}-${day}.pdf`;
}

async function createProxyPdf(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return fail('Trebuie să intri în cont.', 401);
  if (!allowPdf(member.id)) {
    return Response.json(
      {message: 'Ai generat prea multe procuri. Încearcă din nou mai târziu.'},
      {status: 429, headers: {...noStore, 'Retry-After': String(Math.ceil(rateWindowMs / 1000))}},
    );
  }

  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return fail('Cererea nu este validă.', 415);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('Cererea nu este validă.');
  }
  const parsed = validateProxyPdfRequest(body);
  if (typeof parsed === 'string') return fail(parsed);

  const db = await getDatabase();
  const assemblies = await db.query<{
    id: string;
    title: string;
    date: string;
    place: string;
    proxy_deadline: string | null;
    status: string;
    society_id: string;
    society_name: string;
    society_full_name: string;
    proxy_rules: unknown;
  }>(`
    SELECT a.id, a.title, a.date, a.place, a.proxy_deadline, a.status,
           s.id AS society_id, s.name AS society_name, s.full_name AS society_full_name, s.proxy_rules
    FROM assembly a
    JOIN society s ON s.id = a.society_id
    WHERE a.id = $1
    LIMIT 1
  `, [parsed.assemblyId]);
  const assembly = assemblies[0];
  if (!assembly) return fail('Adunarea nu există.', 404);
  if (assembly.status === 'cancelled') return fail('Adunarea a fost anulată.', 409);
  if (
    parsed.society &&
    ![assembly.society_id, assembly.society_name].some(value => value.toLowerCase() === parsed.society.toLowerCase())
  ) {
    return fail('Societatea nu corespunde adunării.');
  }

  const items = await db.query<{id: string; order_index: number; title: string}>(`
    SELECT id, order_index, title FROM agenda_item
    WHERE assembly_id = $1 AND status = 'approved'
    ORDER BY order_index
  `, [assembly.id]);
  if (items.length > maxAgendaItems) return fail('Ordinea de zi are prea multe puncte pentru un singur formular.', 422);
  const known = new Set(items.map(item => item.id));
  if (Object.keys(parsed.instructions).some(id => !known.has(id))) {
    return fail('Instrucțiunile de vot nu corespund ordinii de zi.');
  }

  const memberships = await db.query<{member_number: string | null}>(`
    SELECT member_number FROM membership WHERE member_id = $1 AND society_id = $2 LIMIT 1
  `, [member.id, assembly.society_id]);
  if (memberships.length === 0) {
    return fail('Nu ești membru al societății care organizează această adunare.', 403);
  }

  const rules = typeof assembly.proxy_rules === 'string'
    ? JSON.parse(assembly.proxy_rules) as Record<string, unknown>
    : (assembly.proxy_rules ?? {}) as Record<string, unknown>;
  const maxMembersPerHolder = typeof rules.maxMembersPerHolder === 'number' ? rules.maxMembersPerHolder : null;

  let pdf;
  try {
    pdf = await renderProxyPdf({
      societyId: assembly.society_id,
      societyName: assembly.society_name,
      societyFullName: assembly.society_full_name,
      member: {name: member.name, memberNumber: memberships[0]?.member_number ?? null},
      assembly: {
        title: assembly.title,
        date: assembly.date,
        place: assembly.place,
        proxyDeadline: assembly.proxy_deadline,
      },
      holderName: parsed.holderName,
      agenda: items.map(item => {
        const choice = parsed.instructions[item.id];
        return {
          order: item.order_index,
          title: item.title,
          choice: choice && choice !== 'none' ? choice : null,
        };
      }),
      maxMembersPerHolder,
    });
  } catch (error) {
    // Never log the request: it holds a member's name and the holder's name.
    console.error('proxy-pdf: generation failed', error instanceof Error ? error.name : 'unknown');
    return fail('Procura nu a putut fi generată. Încearcă din nou.', 500);
  }

  if (parsed.keepCopy) {
    // Only the unsigned prepared record the form already keeps; never the PDF itself.
    const saved: Record<string, string> = {};
    for (const [id, choice] of Object.entries(parsed.instructions)) {
      if (choice !== 'none') saved[id] = choice;
    }
    await db.query(`
      INSERT INTO proxy_form (id, member_id, assembly_id, holder_name, instructions, prepared_at)
      VALUES ($1, $2, $3, $4, $5, now())
      ON CONFLICT (member_id, assembly_id)
      DO UPDATE SET holder_name = EXCLUDED.holder_name,
                    instructions = EXCLUDED.instructions,
                    prepared_at = now()
    `, [`proxy_${randomUUID()}`, member.id, assembly.id, parsed.holderName, JSON.stringify(saved)]);
  }

  return new Response(pdf.bytes, {
    headers: {
      ...noStore,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName(assembly.society_id, assembly.date)}"`,
      'Content-Length': String(pdf.bytes.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'X-Proxy-Template-Version': pdf.templateVersion,
      'X-Proxy-Template-Official': String(pdf.isOfficialTemplate),
    },
  });
}

export const proxyPdfRoutes = {
  '/api/member/proxy/pdf': {POST: createProxyPdf},
};
