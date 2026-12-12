// Romanian transactional email templates (HTML + plain text) for the notification
// categories. Essential security email is deliberately NOT a category here: it is not
// controlled by these preferences and must use a separate sender path.

export const emailCategories = [
  'assembly_announced',
  'proxy_deadline',
  'proposal_deadline',
  'summary_published',
] as const;

export type EmailCategory = (typeof emailCategories)[number];

export function isEmailCategory(value: unknown): value is EmailCategory {
  return typeof value === 'string' && (emailCategories as readonly string[]).includes(value);
}

export const categoryLabels: Record<EmailCategory, string> = {
  assembly_announced: 'adunare generală anunțată',
  proxy_deadline: 'termenul pentru procură',
  proposal_deadline: 'termenul pentru propuneri',
  summary_published: 'rezumate noi publicate',
};

export const consentText =
  'Sunt de acord să primesc pe această adresă de email mesaje despre categoriile bifate mai sus ' +
  '(adunări generale, termene și rezumate noi). Pot retrage acordul oricând, dintr-un click, ' +
  'din orice mesaj sau din această pagină.';

export type EmailPayload = {
  assemblyId: string;
  assemblyTitle: string;
  society: string;
  date: string;
  place: string;
  proxyDeadline?: string | null;
  proposalDeadline?: string | null;
  daysLeft?: number;
  itemTitles?: string[];
};

export type RenderedEmail = {subject: string; html: string; text: string};

export type RenderLinks = {
  actionUrl: string;
  unsubscribeUrl: string;
  preferencesUrl: string;
};

const timeZone = 'Europe/Bucharest';

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric', timeZone}).format(
    new Date(value),
  );
}

export function formatDateTime(value: string | Date) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone,
  }).format(new Date(value));
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function daysPhrase(days: number) {
  return days === 1 ? 'o zi' : `${days} zile`;
}

type Content = {
  subject: string;
  preheader: string;
  heading: string;
  paragraphs: string[];
  facts: Array<[string, string]>;
  list?: {title: string; items: string[]};
  action: string;
  reason: string;
};

function content(category: EmailCategory, p: EmailPayload): Content {
  const when = formatDateTime(p.date);
  const facts: Array<[string, string]> = [
    ['Societate', p.society],
    ['Data', when],
    ['Locul', p.place],
  ];

  switch (category) {
    case 'assembly_announced':
      if (p.proxyDeadline) facts.push(['Termen pentru procură', formatDateTime(p.proxyDeadline)]);
      if (p.proposalDeadline) facts.push(['Termen pentru propuneri', formatDateTime(p.proposalDeadline)]);
      return {
        subject: `Adunare generală anunțată: ${p.assemblyTitle}`,
        preheader: `${p.society} · ${formatDate(p.date)}`,
        heading: 'A fost anunțată o adunare generală',
        paragraphs: [
          `${p.society} a anunțat „${p.assemblyTitle}”. Pe Quorum poți citi agenda, rezumatele pe înțelesul tuturor și poți pregăti un formular de procură.`,
        ],
        facts,
        action: 'Vezi adunarea',
        reason: 'ai ales notificările despre adunările generale anunțate',
      };
    case 'proxy_deadline': {
      const days = p.daysLeft ?? 7;
      if (p.proxyDeadline) facts.push(['Termen pentru procură', formatDateTime(p.proxyDeadline)]);
      return {
        subject: `Procură: mai ai ${daysPhrase(days)} · ${p.assemblyTitle}`,
        preheader: `Termenul pentru procură se apropie: ${p.proxyDeadline ? formatDate(p.proxyDeadline) : ''}`,
        heading: `Mai ai ${daysPhrase(days)} pentru procură`,
        paragraphs: [
          `Dacă nu poți participa la „${p.assemblyTitle}”, procura trebuie predată societății înainte de termen. Quorum te ajută să pregătești formularul; nu votăm în numele tău și nu păstrăm procuri semnate.`,
        ],
        facts,
        action: 'Pregătește procura',
        reason: 'ai ales memento-urile despre termenul pentru procură',
      };
    }
    case 'proposal_deadline':
      if (p.proposalDeadline) facts.push(['Termen pentru propuneri', formatDateTime(p.proposalDeadline)]);
      return {
        subject: `Se apropie termenul pentru propuneri · ${p.assemblyTitle}`,
        preheader: `Propunerile se pot depune până la ${p.proposalDeadline ? formatDate(p.proposalDeadline) : 'termenul anunțat'}`,
        heading: 'Se apropie termenul pentru propuneri',
        paragraphs: [
          `Pentru „${p.assemblyTitle}” se mai pot depune și susține propuneri până la termenul anunțat de societate.`,
        ],
        facts,
        action: 'Vezi propunerile',
        reason: 'ai ales memento-urile despre termenul pentru propuneri',
      };
    case 'summary_published': {
      const titles = p.itemTitles ?? [];
      return {
        subject: `Rezumate noi pentru adunarea ${p.society}`,
        preheader: `${titles.length} puncte de agendă explicate pe înțelesul tuturor`,
        heading: 'Rezumate noi pe puncte de agendă',
        paragraphs: [
          `Au fost publicate rezumate verificate pentru „${p.assemblyTitle}”. Fiecare rezumat citează documentul sursă; nu îți spunem cum să votezi.`,
        ],
        facts,
        list: titles.length ? {title: 'Puncte de agendă', items: titles} : undefined,
        action: 'Citește rezumatele',
        reason: 'ai ales notificările despre rezumate noi',
      };
    }
  }
}

export function renderEmail(category: EmailCategory, payload: EmailPayload, links: RenderLinks): RenderedEmail {
  const c = content(category, payload);
  const e = escapeHtml;

  const factRows = c.facts
    .map(([label, value]) =>
      `<tr><td style="padding:4px 16px 4px 0;color:#5b6270;font-size:14px;vertical-align:top">${e(label)}</td>` +
      `<td style="padding:4px 0;font-size:14px;font-weight:600">${e(value)}</td></tr>`)
    .join('');
  const list = c.list
    ? `<p style="margin:16px 0 4px;font-weight:600">${e(c.list.title)}</p><ul style="margin:0;padding-left:20px">${
        c.list.items.map(item => `<li style="margin:2px 0">${e(item)}</li>`).join('')
      }</ul>`
    : '';

  const html = `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1c2230">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${e(c.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px">
<tr><td style="padding:28px 28px 8px;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#5b6270">Quorum · Spațiul artiștilor</td></tr>
<tr><td style="padding:0 28px"><h1 style="margin:8px 0 12px;font-size:22px;line-height:1.3">${e(c.heading)}</h1>
${c.paragraphs.map(par => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55">${e(par)}</p>`).join('')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0">${factRows}</table>
${list}
<p style="margin:24px 0"><a href="${e(links.actionUrl)}" style="display:inline-block;background:#1c2230;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:15px;font-weight:600">${e(c.action)}</a></p>
</td></tr>
<tr><td style="padding:16px 28px 28px;border-top:1px solid #e6e8ec;font-size:12px;line-height:1.5;color:#5b6270">
<p style="margin:0 0 6px">Ai primit acest mesaj pentru că ${e(c.reason)}.</p>
<p style="margin:0"><a href="${e(links.unsubscribeUrl)}" style="color:#5b6270">Nu mai trimite acest tip de mesaje</a> · <a href="${e(links.preferencesUrl)}" style="color:#5b6270">Gestionează notificările</a></p>
</td></tr>
</table></td></tr></table>
</body>
</html>`;

  const lines = [
    c.heading,
    '',
    ...c.paragraphs,
    '',
    ...c.facts.map(([label, value]) => `${label}: ${value}`),
  ];
  if (c.list) lines.push('', `${c.list.title}:`, ...c.list.items.map(item => `- ${item}`));
  lines.push(
    '',
    `${c.action}: ${links.actionUrl}`,
    '',
    '--',
    `Quorum · Spațiul artiștilor. Ai primit acest mesaj pentru că ${c.reason}.`,
    `Nu mai trimite acest tip de mesaje: ${links.unsubscribeUrl}`,
    `Gestionează notificările: ${links.preferencesUrl}`,
  );

  return {subject: c.subject, html, text: lines.join('\n')};
}

export function subjectFor(category: EmailCategory, payload: EmailPayload) {
  return content(category, payload).subject;
}
