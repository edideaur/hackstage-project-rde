import fontkit from '@pdf-lib/fontkit';
import {PDFDocument, rgb, type PDFFont, type PDFPage} from 'pdf-lib';
import regularFontPath from '../../assets/fonts/DejaVuSans.ttf' with {type: 'file'};
import boldFontPath from '../../assets/fonts/DejaVuSans-Bold.ttf' with {type: 'file'};
import {proxyCopyNotice, proxyInstructionSteps} from '../shared/proxy-instructions';
import {getProxyTemplate, type ProxyTemplate, type TemplateBlock} from './proxy-templates';

export type VoteChoice = 'for' | 'against' | 'abstain';

export type ProxyPdfInput = {
  societyId: string;
  societyName: string;
  societyFullName: string;
  member: {name: string | null; memberNumber: string | null};
  assembly: {title: string; date: string | Date; place: string; proxyDeadline: string | Date | null};
  holderName: string;
  agenda: Array<{order: number; title: string; choice: VoteChoice | null}>;
  maxMembersPerHolder?: number | null;
  now?: Date;
};

export type ProxyPdfResult = {
  bytes: Uint8Array<ArrayBuffer>;
  pageCount: number;
  templateVersion: string;
  isOfficialTemplate: boolean;
};

export const A4 = {width: 595.28, height: 841.89} as const;
export const maxProxyPdfPages = 2;
export const maxAgendaItems = 30;
const maxTitleLength = 140; // longer agenda titles are clipped so the form stays within two pages

const margin = 50;
const bottomLimit = 62; // keeps clear of the footer
const choiceLabels: Record<VoteChoice, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
};
const noInstruction = 'Fără instrucțiune';
const blankLine = '.'.repeat(34);
// Tried in order until the document fits on at most two pages.
const scales = [1, 0.88, 0.76];

const ink = rgb(0.1, 0.1, 0.12);
const muted = rgb(0.4, 0.4, 0.45);
const line = rgb(0.72, 0.72, 0.76);

let fontBytes: Promise<{regular: ArrayBuffer; bold: ArrayBuffer}> | undefined;
function loadFonts() {
  fontBytes ??= Promise.all([
    Bun.file(regularFontPath).arrayBuffer(),
    Bun.file(boldFontPath).arrayBuffer(),
  ]).then(([regular, bold]) => ({regular, bold}));
  return fontBytes;
}

const bucharestDate = new Intl.DateTimeFormat('ro-RO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Bucharest',
});
const bucharestDateTime = new Intl.DateTimeFormat('ro-RO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Bucharest',
});

/** Collapses control characters and whitespace; NFC keeps comma-below and cedilla letters as typed. */
export function cleanText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDeadline(value: string | Date | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : bucharestDateTime.format(date);
}

function clip(text: string, max: number) {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}

function templateValues(input: ProxyPdfInput): Record<string, string | null> {
  const limit = input.maxMembersPerHolder;
  const assemblyDate = new Date(input.assembly.date);
  return {
    memberName: input.member.name ? cleanText(input.member.name) || null : null,
    memberNumber: input.member.memberNumber ? cleanText(input.member.memberNumber) || null : null,
    holderName: cleanText(input.holderName) || null,
    societyName: cleanText(input.societyName),
    societyFullName: cleanText(input.societyFullName),
    assemblyTitle: cleanText(input.assembly.title),
    assemblyDate: Number.isNaN(assemblyDate.getTime()) ? null : bucharestDate.format(assemblyDate),
    assemblyPlace: cleanText(input.assembly.place) || null,
    proxyDeadline: formatDeadline(input.assembly.proxyDeadline),
    holderLimitNote: limit
      ? `Conform regulilor societății, un mandatar poate reprezenta cel mult ${limit} membri.`
      : '',
  };
}

function interpolate(text: string, values: Record<string, string | null>) {
  return cleanText(
    text.replace(/\{\{(\w*)\}\}/g, (_match, key: string) => {
      const value = key ? values[key] : null;
      return value === null || value === undefined ? blankLine : value;
    }),
  );
}

type Painter = {
  doc: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  supported: Set<number>;
  page: PDFPage;
  y: number;
  scale: number;
};

function safe(p: Painter, text: string) {
  let out = '';
  for (const char of cleanText(text)) {
    out += p.supported.has(char.codePointAt(0)!) ? char : '?';
  }
  return out;
}

/** Wraps on spaces; a word wider than the line is broken by character so nothing overflows. */
export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  const width = (value: string) => font.widthOfTextAtSize(value, size);

  for (const word of text.split(' ')) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (width(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = '';
    let rest = word;
    while (width(rest) > maxWidth) {
      let cut = Array.from(rest);
      while (cut.length > 1 && width(cut.join('')) > maxWidth) cut = cut.slice(0, -1);
      lines.push(cut.join(''));
      rest = rest.slice(cut.join('').length);
    }
    current = rest;
  }
  if (current) lines.push(current);
  return lines;
}

function newPage(p: Painter) {
  p.page = p.doc.addPage([A4.width, A4.height]);
  p.y = A4.height - margin;
}

function ensure(p: Painter, height: number) {
  if (p.y - height < bottomLimit) newPage(p);
}

function textLines(p: Painter, text: string, font: PDFFont, size: number, maxWidth: number) {
  return wrapText(safe(p, text), font, size, maxWidth);
}

function drawLines(
  p: Painter,
  lines: string[],
  opts: {x: number; font: PDFFont; size: number; leading: number; color?: ReturnType<typeof rgb>; center?: boolean},
) {
  for (const text of lines) {
    ensure(p, opts.leading);
    const width = opts.font.widthOfTextAtSize(text, opts.size);
    const x = opts.center ? (A4.width - width) / 2 : opts.x;
    p.page.drawText(text, {x, y: p.y - opts.size, size: opts.size, font: opts.font, color: opts.color ?? ink});
    p.y -= opts.leading;
  }
}

function drawParagraph(
  p: Painter,
  text: string,
  opts: {font?: PDFFont; size?: number; gap?: number; color?: ReturnType<typeof rgb>; center?: boolean; x?: number; width?: number},
) {
  if (!text) return;
  const size = (opts.size ?? 10) * p.scale;
  const font = opts.font ?? p.regular;
  const x = opts.x ?? margin;
  const maxWidth = opts.width ?? A4.width - margin - x;
  drawLines(p, textLines(p, text, font, size, maxWidth), {
    x, font, size, leading: size * 1.4, color: opts.color, center: opts.center,
  });
  p.y -= (opts.gap ?? 6) * p.scale;
}

function drawHeading(p: Painter, text: string) {
  const size = 10.5 * p.scale;
  ensure(p, size * 1.4 * 2 + 8);
  p.y -= 4 * p.scale;
  drawLines(p, textLines(p, text, p.bold, size, A4.width - 2 * margin), {
    x: margin, font: p.bold, size, leading: size * 1.5,
  });
  p.page.drawLine({
    start: {x: margin, y: p.y + 2},
    end: {x: A4.width - margin, y: p.y + 2},
    thickness: 0.6,
    color: line,
  });
  p.y -= 5 * p.scale;
}

function drawFacts(p: Painter, rows: Array<{label: string; value: string}>, values: Record<string, string | null>) {
  const size = 10 * p.scale;
  const labelWidth = 165;
  const valueX = margin + labelWidth + 8;
  const valueWidth = A4.width - margin - valueX;
  for (const row of rows) {
    const label = textLines(p, interpolate(row.label, values), p.regular, size, labelWidth);
    const value = textLines(p, interpolate(row.value, values), p.bold, size, valueWidth);
    const count = Math.max(label.length, value.length);
    const leading = size * 1.4;
    ensure(p, count * leading);
    label.forEach((text, i) => p.page.drawText(text, {
      x: margin, y: p.y - size - i * leading, size, font: p.regular, color: muted,
    }));
    value.forEach((text, i) => p.page.drawText(text, {
      x: valueX, y: p.y - size - i * leading, size, font: p.bold, color: ink,
    }));
    p.y -= count * leading + 2 * p.scale;
  }
  p.y -= 3 * p.scale;
}

function drawVotes(p: Painter, input: ProxyPdfInput, heading: string) {
  drawHeading(p, heading);
  const size = 9.5 * p.scale;
  const leading = size * 1.4;
  const numberWidth = 24;
  const choiceWidth = 118;
  const titleX = margin + numberWidth;
  const titleWidth = A4.width - margin - choiceWidth - 10 - titleX;
  const choiceX = A4.width - margin - choiceWidth;

  const header = () => {
    ensure(p, leading + 6);
    p.page.drawText(safe(p, 'Nr.'), {x: margin, y: p.y - size, size, font: p.bold, color: muted});
    p.page.drawText(safe(p, 'Punct pe ordinea de zi'), {x: titleX, y: p.y - size, size, font: p.bold, color: muted});
    p.page.drawText(safe(p, 'Instrucțiune'), {x: choiceX, y: p.y - size, size, font: p.bold, color: muted});
    p.y -= leading + 3;
  };
  header();

  const items = input.agenda.slice(0, maxAgendaItems);
  for (const item of items) {
    const title = textLines(p, clip(cleanText(item.title), maxTitleLength), p.regular, size, titleWidth);
    const choice = item.choice ? choiceLabels[item.choice] : noInstruction;
    const choiceFont = item.choice ? p.bold : p.regular;
    const choiceLines = textLines(p, choice, choiceFont, size, choiceWidth);
    const count = Math.max(title.length, choiceLines.length);
    if (p.y - count * leading < bottomLimit) {
      newPage(p);
      header();
    }
    p.page.drawText(safe(p, `${item.order}.`), {x: margin, y: p.y - size, size, font: p.regular, color: ink});
    title.forEach((text, i) => p.page.drawText(text, {
      x: titleX, y: p.y - size - i * leading, size, font: p.regular, color: ink,
    }));
    choiceLines.forEach((text, i) => p.page.drawText(text, {
      x: choiceX, y: p.y - size - i * leading, size, font: choiceFont, color: item.choice ? ink : muted,
    }));
    p.y -= count * leading + 2;
    p.page.drawLine({
      start: {x: margin, y: p.y},
      end: {x: A4.width - margin, y: p.y},
      thickness: 0.4,
      color: line,
    });
    p.y -= 4 * p.scale;
  }
  if (input.agenda.length > items.length) {
    drawParagraph(p, `Încă ${input.agenda.length - items.length} puncte nu sunt afișate aici.`, {color: muted, size: 9});
  }
  p.y -= 6 * p.scale;
}

function drawSignature(p: Painter, dateLabel: string, signatureLabel: string) {
  const size = 10 * p.scale;
  const height = 54 * p.scale;
  ensure(p, height + 8);
  const top = p.y;
  const baseline = top - height + 14;
  const half = (A4.width - 2 * margin) / 2;
  p.page.drawText(safe(p, `${dateLabel}:`), {x: margin, y: top - size, size, font: p.regular, color: muted});
  p.page.drawLine({
    start: {x: margin, y: baseline}, end: {x: margin + half - 40, y: baseline}, thickness: 0.7, color: ink,
  });
  const sigX = margin + half + 10;
  p.page.drawText(safe(p, `${signatureLabel}:`), {
    x: sigX, y: top - size, size, font: p.regular, color: muted,
  });
  p.page.drawLine({
    start: {x: sigX, y: baseline}, end: {x: A4.width - margin, y: baseline}, thickness: 0.7, color: ink,
  });
  p.y = top - height - 6 * p.scale;
}

function drawInstructions(p: Painter, heading: string, deadlineLabel: string | null) {
  const steps = proxyInstructionSteps(deadlineLabel);
  const size = 9 * p.scale;
  const leading = size * 1.35;
  const pad = 7;
  const innerX = margin + pad;
  const innerWidth = A4.width - 2 * margin - 2 * pad - 14;
  const stepLines = steps.map(step => textLines(p, step, p.regular, size, innerWidth));
  const noticeLines = textLines(p, proxyCopyNotice, p.regular, size * 0.95, innerWidth + 14);
  const bodyHeight =
    leading * 1.6 + stepLines.reduce((sum, lines) => sum + lines.length * leading + 2, 0) +
    noticeLines.length * leading + pad * 2;
  ensure(p, bodyHeight);
  const top = p.y;
  p.page.drawRectangle({
    x: margin, y: top - bodyHeight, width: A4.width - 2 * margin, height: bodyHeight,
    borderColor: line, borderWidth: 0.8,
  });
  let y = top - pad;
  p.page.drawText(safe(p, heading), {x: innerX, y: y - size, size, font: p.bold, color: ink});
  y -= leading * 1.6;
  stepLines.forEach((lines, index) => {
    p.page.drawText(`${index + 1}.`, {x: innerX, y: y - size, size, font: p.bold, color: ink});
    lines.forEach((text, i) => p.page.drawText(text, {
      x: innerX + 14, y: y - size - i * leading, size, font: p.regular, color: ink,
    }));
    y -= lines.length * leading + 2;
  });
  noticeLines.forEach((text, i) => p.page.drawText(text, {
    x: innerX, y: y - size - i * leading, size: size * 0.95, font: p.regular, color: muted,
  }));
  p.y = top - bodyHeight - 6;
}

function drawFooters(p: Painter, template: ProxyTemplate, generated: string) {
  const pages = p.doc.getPages();
  const size = 7.5;
  pages.forEach((page, index) => {
    const note = template.footerNote
      ? `${template.footerNote} · șablon ${template.id} ${template.templateVersion}`
      : `Șablon ${template.id} ${template.templateVersion}`;
    const right = `Pagina ${index + 1} din ${pages.length}`;
    page.drawLine({
      start: {x: margin, y: 46}, end: {x: A4.width - margin, y: 46}, thickness: 0.5, color: line,
    });
    const lines = wrapText(safe(p, note), p.regular, size, A4.width - 2 * margin - 80);
    lines.slice(0, 2).forEach((text, i) => page.drawText(text, {
      x: margin, y: 36 - i * 9, size, font: p.regular, color: muted,
    }));
    const rightWidth = p.regular.widthOfTextAtSize(right, size);
    page.drawText(right, {x: A4.width - margin - rightWidth, y: 36, size, font: p.regular, color: muted});
    page.drawText(safe(p, `Generat de Quorum la ${generated}`), {
      x: margin, y: 18, size, font: p.regular, color: muted,
    });
  });
}

function drawBlock(
  p: Painter,
  block: TemplateBlock,
  input: ProxyPdfInput,
  values: Record<string, string | null>,
  deadlineLabel: string | null,
) {
  switch (block.kind) {
    case 'title':
      drawParagraph(p, interpolate(block.text, values), {font: p.bold, size: 15, center: true, gap: 4});
      break;
    case 'subtitle':
      drawParagraph(p, interpolate(block.text, values), {size: 9.5, center: true, color: muted, gap: 8});
      break;
    case 'heading':
      drawHeading(p, interpolate(block.text, values));
      break;
    case 'facts':
      drawFacts(p, block.rows, values);
      break;
    case 'paragraph':
      drawParagraph(p, interpolate(block.text, values), {});
      break;
    case 'votes':
      drawVotes(p, input, block.heading);
      break;
    case 'signature':
      drawSignature(p, block.dateLabel, block.signatureLabel);
      break;
    case 'instructions':
      drawInstructions(p, block.heading, deadlineLabel);
      break;
  }
}

async function renderOnce(
  input: ProxyPdfInput,
  template: ProxyTemplate,
  scale: number,
  fonts: {regular: ArrayBuffer; bold: ArrayBuffer},
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, {subset: true});
  const bold = await doc.embedFont(fonts.bold, {subset: true});
  const now = input.now ?? new Date();
  doc.setTitle(`Procură ${cleanText(input.societyName)}`);
  doc.setProducer('Quorum');
  doc.setCreator('Quorum');
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  const p: Painter = {
    doc,
    regular,
    bold,
    supported: new Set(regular.getCharacterSet()),
    page: doc.addPage([A4.width, A4.height]),
    y: A4.height - margin,
    scale,
  };
  const values = templateValues(input);
  const deadlineLabel = values.proxyDeadline;
  for (const block of template.blocks) drawBlock(p, block, input, values, deadlineLabel);
  drawFooters(p, template, bucharestDateTime.format(now));
  return doc;
}

export async function renderProxyPdf(input: ProxyPdfInput): Promise<ProxyPdfResult> {
  const template = getProxyTemplate(input.societyId);
  const fonts = await loadFonts();
  for (const scale of scales) {
    const doc = await renderOnce(input, template, scale, fonts);
    if (doc.getPageCount() <= maxProxyPdfPages) {
      return {
        bytes: new Uint8Array(await doc.save()),
        pageCount: doc.getPageCount(),
        templateVersion: template.templateVersion,
        isOfficialTemplate: template.isOfficialTemplate,
      };
    }
  }
  throw new Error('Procura nu încape pe două pagini.');
}
