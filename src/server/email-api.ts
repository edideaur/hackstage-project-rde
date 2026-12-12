import {timingSafeEqual} from 'node:crypto';
import {getDatabase} from './db';
import {applyUnsubscribe, emailCategories, suppressAddress, verifyUnsubscribeToken, type EmailCategory} from './email';
import {categoryLabels, consentText, escapeHtml} from './email-templates';
import {getRequestMember} from './member-api';

const noStore = {'Cache-Control': 'no-store'};
const emailPattern = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function fail(message: string, status = 400) {
  return json({message}, status);
}

export function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && emailPattern.test(email) ? email : null;
}

type MemberEmailRow = {
  email: string | null;
  email_consent_at: string | null;
  email_suppressed_at: string | null;
};

async function readPreferences(memberId: string) {
  const db = await getDatabase();
  const member = (await db.query<MemberEmailRow>(
    'SELECT email, email_consent_at, email_suppressed_at FROM member WHERE id = $1',
    [memberId],
  ))[0];
  const rows = await db.query<{category: string; enabled: boolean}>(
    'SELECT category, enabled FROM email_preference WHERE member_id = $1',
    [memberId],
  );
  const enabled = new Map(rows.map(row => [row.category, row.enabled]));
  return {
    email: member?.email ?? null,
    consent: Boolean(member?.email && member.email_consent_at),
    consentAt: member?.email_consent_at ?? null,
    suppressed: Boolean(member?.email_suppressed_at),
    consentText,
    categories: Object.fromEntries(emailCategories.map(category => [category, enabled.get(category) === true])) as
      Record<EmailCategory, boolean>,
  };
}

async function getPreferences(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);
  return json(await readPreferences(member.id));
}

async function putPreferences(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  let body: Record<string, unknown> | null = null;
  try {
    const parsed = await request.json();
    body = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    body = null;
  }
  if (!body) return fail('Cererea nu este validă.');

  const rawCategories = body.categories && typeof body.categories === 'object'
    ? body.categories as Record<string, unknown> : {};
  const wanted = Object.fromEntries(
    emailCategories.map(category => [category, rawCategories[category] === true]),
  ) as Record<EmailCategory, boolean>;
  const anyEnabled = Object.values(wanted).some(Boolean);

  const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
  const db = await getDatabase();
  const current = (await db.query<MemberEmailRow>(
    'SELECT email, email_consent_at, email_suppressed_at FROM member WHERE id = $1',
    [member.id],
  ))[0];

  if (!rawEmail) {
    // No address means no mail: drop the address, the consent and every opt-in.
    if (anyEnabled) return fail('Adaugă o adresă de email ca să primești notificări.');
    await db.query(`
      UPDATE member SET email = NULL, email_consent_at = NULL, email_suppressed_at = NULL WHERE id = $1
    `, [member.id]);
  } else {
    const email = normalizeEmail(rawEmail);
    if (!email) return fail('Adresa de email nu pare validă.');
    if (body.consent !== true) return fail('Bifează acordul pentru a primi emailuri.');
    const changed = email !== current?.email;
    await db.query(`
      UPDATE member SET
        email = $2,
        email_consent_at = CASE WHEN $3::boolean OR email_consent_at IS NULL THEN now() ELSE email_consent_at END,
        email_suppressed_at = CASE WHEN $3::boolean THEN NULL ELSE email_suppressed_at END
      WHERE id = $1
    `, [member.id, email, changed]);
  }

  for (const category of emailCategories) {
    await db.query(`
      INSERT INTO email_preference (member_id, category, enabled, updated_at)
      VALUES ($1, $2, $3, now())
      ON CONFLICT (member_id, category) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()
    `, [member.id, category, rawEmail ? wanted[category] : false]);
  }
  // Anything still queued for a category that is now off must not be sent.
  await db.query(`
    UPDATE email_outbox SET status = 'skipped', last_error = 'opted_out'
    WHERE member_id = $1 AND status = 'queued' AND category NOT IN (
      SELECT category FROM email_preference WHERE member_id = $1 AND enabled
    )
  `, [member.id]);

  return json(await readPreferences(member.id));
}

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html>
<html lang="ro">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)} · Quorum</title></head>
<body style="margin:0;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1c2230">
<main style="max-width:480px;margin:12vh auto;padding:28px;background:#fff;border-radius:8px">
<p style="margin:0 0 8px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#5b6270">Quorum · Spațiul artiștilor</p>
<h1 style="margin:0 0 12px;font-size:22px">${escapeHtml(title)}</h1>
${body}
</main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

// GET serves the link in the email; POST serves RFC 8058 one-click (List-Unsubscribe-Post).
// Neither needs a login: the signed token identifies the member and the category.
async function unsubscribe(request: Request) {
  const token = new URL(request.url).searchParams.get('token');
  let verified: ReturnType<typeof verifyUnsubscribeToken> = null;
  try {
    verified = verifyUnsubscribeToken(token);
  } catch {
    verified = null;
  }
  if (!verified) {
    return request.method === 'POST'
      ? new Response('Invalid token', {status: 400, headers: noStore})
      : page('Link invalid', '<p style="line-height:1.55">Linkul de dezabonare nu este valid sau a fost modificat. Poți gestiona notificările din contul tău.</p>' +
          '<p><a href="/members/notifications">Gestionează notificările</a></p>', 400);
  }
  const db = await getDatabase();
  await applyUnsubscribe(db, verified.memberId, verified.category);
  if (request.method === 'POST') return new Response('OK', {status: 200, headers: noStore});
  return page('Te-ai dezabonat', `<p style="line-height:1.55">Nu vei mai primi emailuri despre: <strong>${
    escapeHtml(categoryLabels[verified.category])
  }</strong>. Celelalte notificări rămân neschimbate.</p><p><a href="/members/notifications">Gestionează toate notificările</a></p>`);
}

function secretMatches(given: string | null, expected: string) {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Bounce / complaint events from the provider. Authenticated by a shared secret
// (EMAIL_WEBHOOK_SECRET) sent as `x-webhook-secret`, a Bearer token or `?secret=`.
async function webhook(request: Request) {
  const expected = Bun.env.EMAIL_WEBHOOK_SECRET?.trim();
  if (!expected) return json({message: 'Webhook neconfigurat.'}, 503);
  const url = new URL(request.url);
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const given = request.headers.get('x-webhook-secret') ?? bearer ?? url.searchParams.get('secret');
  if (!secretMatches(given, expected)) return json({message: 'Acces interzis.'}, 401);

  let body: Record<string, unknown> | null = null;
  try {
    const parsed = await request.json();
    body = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    body = null;
  }
  if (!body) return fail('Cererea nu este validă.');

  const type = typeof body.type === 'string' ? body.type : '';
  const data = body.data && typeof body.data === 'object' ? body.data as Record<string, unknown> : {};
  const bounce = data.bounce && typeof data.bounce === 'object' ? data.bounce as Record<string, unknown> : {};
  const transient = typeof bounce.type === 'string' && bounce.type.toLowerCase() === 'transient';
  const suppressible = type === 'email.complained' || (type === 'email.bounced' && !transient);
  if (!suppressible) return json({ok: true, suppressed: 0});

  const recipients = Array.isArray(data.to) ? data.to : typeof data.to === 'string' ? [data.to] : [];
  const db = await getDatabase();
  let suppressed = 0;
  for (const address of recipients) {
    const email = normalizeEmail(address);
    if (email) suppressed += await suppressAddress(db, email);
  }
  return json({ok: true, suppressed});
}

export const emailApiRoutes = {
  '/api/member/email-preferences': {GET: getPreferences, PUT: putPreferences},
  '/api/email/unsubscribe': {GET: unsubscribe, POST: unsubscribe},
  '/api/email/webhook': {POST: webhook},
};
