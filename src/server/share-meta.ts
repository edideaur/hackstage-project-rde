import type {Database} from './db';

/**
 * Share metadata for a single public page (an assembly or a proposal).
 *
 * Only the public title, the summary, the society name, the date and the place
 * are read. Vote intentions, member names, phone numbers and membership numbers
 * are never part of the payload, so a shared link cannot leak how someone voted.
 */
export type ShareMeta = {
  title: string;
  description: string;
  image: string;
  url: string;
  type: 'article';
  twitterCard: 'summary';
};

type ProposalRow = {
  title: string;
  summary: string;
  society: string;
};

type AssemblyRow = {
  title: string;
  place: string;
  date: string | Date;
  society: string;
};

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Truncate to a whole word so social cards stay readable. */
export function clipText(value: string, maxLength = 200) {
  const text = value.trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function shareUrlFor(pathname: string, baseUrl: URL) {
  const clean = pathname.split(/[?#]/)[0];
  return new URL(clean, baseUrl).href;
}

function formatAssemblyDate(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export async function shareMetaForPath(
  database: Database,
  pathname: string,
  baseUrl: URL,
): Promise<ShareMeta | null> {
  const path = pathname.split(/[?#]/)[0];
  const proposal = path.match(/^\/members\/proposals\/([^/]+)$/);
  if (proposal) {
    const rows = await database.query<ProposalRow>(`
      SELECT p.title, p.summary, s.name AS society
      FROM proposal p JOIN society s ON s.id = p.society_id
      WHERE p.id = $1 AND p.status IN ('open', 'closed') LIMIT 1
    `, [decodeURIComponent(proposal[1])]);
    const row = rows[0];
    if (!row) return null;
    return {
      title: row.title,
      description: clipText(`${row.society} · ${row.summary}`),
      image: new URL('/icons/icon-512.png', baseUrl).href,
      url: shareUrlFor(`/members/proposals/${encodeURIComponent(decodeURIComponent(proposal[1]))}`, baseUrl),
      type: 'article',
      twitterCard: 'summary',
    };
  }

  const assembly = path.match(/^\/members\/assemblies\/([^/]+)$/);
  if (assembly) {
    const rows = await database.query<AssemblyRow>(`
      SELECT a.title, a.place, a.date, s.name AS society
      FROM assembly a JOIN society s ON s.id = a.society_id
      WHERE a.id = $1 LIMIT 1
    `, [decodeURIComponent(assembly[1])]);
    const row = rows[0];
    if (!row) return null;
    const date = formatAssemblyDate(row.date);
    const description = [row.society, date, row.place].filter(Boolean).join(' · ');
    return {
      title: row.title,
      description: clipText(description),
      image: new URL('/icons/icon-512.png', baseUrl).href,
      url: shareUrlFor(`/members/assemblies/${encodeURIComponent(decodeURIComponent(assembly[1]))}`, baseUrl),
      type: 'article',
      twitterCard: 'summary',
    };
  }

  return null;
}

function metaTag(attribute: 'property' | 'name', key: string, content: string) {
  return `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
}

function replaceMeta(html: string, attribute: 'property' | 'name', key: string, content: string) {
  const tag = metaTag(attribute, key, content);
  const pattern = new RegExp(`<meta\\s+${attribute}="${key}"[^>]*>`, 'i');
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function injectShareMeta(html: string, meta: ShareMeta) {
  const title = escapeHtml(meta.title);
  let result = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title} · Quorum</title>`);
  result = replaceMeta(result, 'property', 'og:title', meta.title);
  result = replaceMeta(result, 'property', 'og:description', meta.description);
  result = replaceMeta(result, 'property', 'og:url', meta.url);
  result = replaceMeta(result, 'property', 'og:type', meta.type);
  result = replaceMeta(result, 'property', 'og:image', meta.image);
  result = replaceMeta(result, 'property', 'og:site_name', 'Quorum');
  result = replaceMeta(result, 'name', 'description', meta.description);
  result = replaceMeta(result, 'name', 'twitter:card', meta.twitterCard);
  result = replaceMeta(result, 'name', 'twitter:title', meta.title);
  result = replaceMeta(result, 'name', 'twitter:description', meta.description);
  return result;
}
