// Minimal in-memory PDF writer for the unsigned proxy that is handed to the
// e-signature provider. There is no PDF library in this build (EDI-52 owns the
// polished per-society layouts), so this produces a plain, clearly-marked
// "model orientativ" PDF with the standard Helvetica face. The bytes exist only
// in this request: they are streamed to the provider and never stored in the DB.
//
// Romanian diacritics are transliterated because the built-in Helvetica font in
// a PDF has no comma-below glyphs without a vendored font. The printed fallback
// in the browser keeps the original diacritics.

export type ProxyPdfInstruction = {
  order: number;
  title: string;
  choice: string | null;
};

export type ProxyPdfInput = {
  society: string;
  assemblyTitle: string;
  assemblyDate: string | null;
  place: string | null;
  proxyDeadline: string | null;
  memberName: string | null;
  holderName: string | null;
  instructions: ProxyPdfInstruction[];
};

const transliteration: Record<string, string> = {
  'ă': 'a', 'â': 'a', 'î': 'i', 'ș': 's', 'ş': 's', 'ț': 't', 'ţ': 't',
  'Ă': 'A', 'Â': 'A', 'Î': 'I', 'Ș': 'S', 'Ş': 'S', 'Ț': 'T', 'Ţ': 'T',
  '„': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '…': '...',
};

const choiceLabels: Record<string, string> = {
  for: 'Pentru',
  against: 'Impotriva',
  abstain: 'Abstinere',
};

function ascii(value: string) {
  return [...value].map(char => transliteration[char] ?? (char.codePointAt(0)! < 128 ? char : '?')).join('');
}

function pdfText(value: string) {
  return ascii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[\r\n]+/g, ' ');
}

function wrap(value: string, width = 88) {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

function isoDate(value: string | null) {
  if (!value) return 'neconfirmat';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(date);
}

function contentFor(lines: string[]) {
  const body = lines.map(line => `(${pdfText(line)}) Tj T*`).join('\n');
  return `BT\n/F1 11 Tf\n50 800 Td\n15 TL\n${body}\nET\n`;
}

function pageStreams(lines: string[]) {
  const perPage = 46;
  const pages: string[] = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(contentFor(lines.slice(index, index + perPage)));
  }
  return pages.length > 0 ? pages : [contentFor(['Procura'])];
}

export function buildUnsignedProxyPdf(input: ProxyPdfInput): Uint8Array {
  const instructions = input.instructions.length > 0
    ? input.instructions.flatMap(item => wrap(
      `${item.order}. ${item.title} - ${choiceLabels[item.choice ?? ''] ?? 'fara instructiune'}`,
    ))
    : ['Nu ai notat instructiuni. Mandatarul poate decide? Scrie aici: ______________________________'];

  const lines = [
    'QUORUM - MODEL ORIENTATIV DE PROCURA',
    '',
    `Societatea: ${input.society}`,
    `Adunarea: ${input.assemblyTitle}`,
    `Data adunarii: ${isoDate(input.assemblyDate)}`,
    `Locul: ${input.place ?? 'neconfirmat'}`,
    `Termen procuri: ${isoDate(input.proxyDeadline)}`,
    '',
    `Membru: ${input.memberName ?? '____________________________'}`,
    `Mandatar: ${input.holderName ?? '____________________________'}`,
    '',
    'Prin prezenta imputernicesc mandatarul sa ma reprezinte la adunarea de mai sus',
    'si sa voteze conform instructiunilor de mai jos.',
    '',
    'INSTRUCTIUNI DE VOT',
    ...instructions,
    '',
    'Semnatura membrului: ______________________________',
    'Data semnarii: ____________________________________',
    '',
    'Acest document este un model orientativ generat de Quorum. Nu este emis de',
    'societate si nu are valoare juridica fara semnatura ta si fara respectarea',
    'regulilor societatii. Quorum nu este furnizor de servicii de incredere',
    'calificat si nu pastreaza documentul semnat.',
  ];

  const streams = pageStreams(lines);
  const objects: string[] = [];
  const pageObjectNumbers = streams.map((_, index) => 5 + index * 2);
  const kids = pageObjectNumbers.map(number => `${number} 0 R`).join(' ');

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${streams.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '';

  streams.forEach((stream, index) => {
    const contentNumber = 4 + index * 2;
    const pageNumber = 5 + index * 2;
    objects[contentNumber] = `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}endstream`;
    objects[pageNumber] = [
      '<< /Type /Page',
      '/Parent 2 0 R',
      '/MediaBox [0 0 595 842]',
      '/Resources << /Font << /F1 3 0 R >> >>',
      `/Contents ${contentNumber} 0 R >>`,
    ].join(' ');
  });

  const maxObject = Math.max(...objects.keys());
  let body = '%PDF-1.4\n';
  const offsets: number[] = new Array(maxObject + 1).fill(0);
  for (let number = 1; number <= maxObject; number += 1) {
    if (!objects[number]) continue;
    offsets[number] = body.length;
    body += `${number} 0 obj\n${objects[number]}\nendobj\n`;
  }
  const xrefOffset = body.length;
  body += `xref\n0 ${maxObject + 1}\n0000000000 65535 f \n`;
  for (let number = 1; number <= maxObject; number += 1) {
    body += `${String(offsets[number] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${maxObject + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(body);
}
