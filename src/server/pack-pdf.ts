// Renders a simple block model to a PDF with an embedded DejaVu Sans TTF so
// Romanian diacritics (ă â î ș ț) come out correctly. The same blocks are
// rendered to Markdown in submission-pack.ts.

import fontkit from '@pdf-lib/fontkit';
import {PDFDocument, rgb, type PDFFont, type PDFPage} from 'pdf-lib';
import regularFontPath from '../../assets/fonts/DejaVuSans.ttf' with {type: 'file'};
import boldFontPath from '../../assets/fonts/DejaVuSans-Bold.ttf' with {type: 'file'};

export type Block =
  | {type: 'h1' | 'h2' | 'p' | 'bullet' | 'small'; text: string}
  | {type: 'notice'; text: string}
  | {type: 'gap'};

const A4 = {width: 595.28, height: 841.89};
const margin = 56;
const fontCache: {regular?: Uint8Array; bold?: Uint8Array} = {};

async function fontBytes() {
  fontCache.regular ??= new Uint8Array(await Bun.file(regularFontPath).arrayBuffer());
  fontCache.bold ??= new Uint8Array(await Bun.file(boldFontPath).arrayBuffer());
  return fontCache as {regular: Uint8Array; bold: Uint8Array};
}

function clean(text: string) {
  // Control characters have no glyph; keep newlines as line breaks.
  return text.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const lines: string[] = [];
  for (const paragraph of clean(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      let rest = word;
      // A single token wider than the line (a long URL): break it by characters.
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

export async function renderPdf(options: {title: string; footer: string; blocks: Block[]}): Promise<Uint8Array> {
  const bytes = await fontBytes();
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(options.title);
  pdf.setProducer('Quorum');
  pdf.setCreator('Quorum');
  const regular = await pdf.embedFont(bytes.regular, {subset: true});
  const bold = await pdf.embedFont(bytes.bold, {subset: true});
  const textWidth = A4.width - margin * 2;

  let page: PDFPage = pdf.addPage([A4.width, A4.height]);
  let y = A4.height - margin;
  const ensure = (needed: number) => {
    if (y - needed < margin + 20) {
      page = pdf.addPage([A4.width, A4.height]);
      y = A4.height - margin;
    }
  };

  const drawLines = (lines: string[], font: PDFFont, size: number, x: number, color = rgb(0.1, 0.1, 0.1)) => {
    const lead = size * 1.4;
    for (const line of lines) {
      ensure(lead);
      y -= lead;
      if (line) page.drawText(line, {x, y, size, font, color});
    }
  };

  for (const block of options.blocks) {
    switch (block.type) {
      case 'h1':
        y -= 6;
        drawLines(wrap(block.text, bold, 17, textWidth), bold, 17, margin);
        y -= 6;
        break;
      case 'h2':
        y -= 8;
        ensure(40);
        drawLines(wrap(block.text, bold, 12, textWidth), bold, 12, margin);
        y -= 2;
        break;
      case 'p':
        drawLines(wrap(block.text, regular, 10.5, textWidth), regular, 10.5, margin);
        y -= 5;
        break;
      case 'small':
        drawLines(wrap(block.text, regular, 8.5, textWidth), regular, 8.5, margin, rgb(0.35, 0.35, 0.35));
        y -= 3;
        break;
      case 'bullet': {
        const lines = wrap(block.text, regular, 10.5, textWidth - 14);
        ensure(15);
        const firstBaseline = y - 10.5 * 1.4;
        const firstPage = page;
        drawLines(lines, regular, 10.5, margin + 14);
        firstPage.drawText('•', {x: margin + 3, y: firstBaseline, size: 10.5, font: regular});
        y -= 2;
        break;
      }
      case 'notice': {
        const lines = wrap(block.text, bold, 10, textWidth - 16);
        const height = lines.length * 14 + 12;
        ensure(height);
        page.drawRectangle({
          x: margin, y: y - height, width: textWidth, height,
          color: rgb(1, 0.95, 0.8), borderColor: rgb(0.8, 0.55, 0.1), borderWidth: 1,
        });
        y -= 6;
        drawLines(lines, bold, 10, margin + 8, rgb(0.45, 0.25, 0));
        y -= 12;
        break;
      }
      case 'gap':
        y -= 12;
        break;
    }
  }

  const pages = pdf.getPages();
  pages.forEach((target, index) => {
    target.drawText(clean(options.footer), {x: margin, y: 28, size: 7.5, font: regular, color: rgb(0.4, 0.4, 0.4), maxWidth: textWidth - 60});
    target.drawText(`${index + 1}/${pages.length}`, {x: A4.width - margin - 24, y: 28, size: 7.5, font: regular, color: rgb(0.4, 0.4, 0.4)});
  });
  return pdf.save();
}

export function blocksToMarkdown(blocks: Block[]) {
  let out = '';
  let previous: Block['type'] | null = null;
  for (const block of blocks) {
    if (block.type === 'gap') continue;
    const text = {
      h1: `# ${block.type === 'h1' ? block.text : ''}`,
      h2: `## ${block.type === 'h2' ? block.text : ''}`,
      p: block.type === 'p' ? block.text : '',
      small: block.type === 'small' ? `_${block.text}_` : '',
      bullet: block.type === 'bullet' ? `- ${block.text}` : '',
      notice: block.type === 'notice' ? `> **${block.text}**` : '',
      gap: '',
    }[block.type];
    out += previous === null ? '' : previous === 'bullet' && block.type === 'bullet' ? '\n' : '\n\n';
    out += text;
    previous = block.type;
  }
  return `${out}\n`;
}
