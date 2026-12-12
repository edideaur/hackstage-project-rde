import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {PDFDict, PDFDocument, PDFName} from 'pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {closeDatabase, ensureDatabase, getDatabase} from './db';
import {memberApiRoutes} from './member-api';
import {A4, maxAgendaItems, renderProxyPdf, wrapText, type ProxyPdfInput} from './proxy-pdf';
import {validateProxyPdfRequest, proxyPdfRoutes} from './proxy-pdf-api';
import {proxyTemplates} from './proxy-templates';

const societies = [
  {
    id: 'upfr',
    name: 'UPFR',
    fullName: 'Uniunea Producătorilor de Fonograme din România',
    fields: ['Producător de fonograme', 'Nr. de înregistrare producător', 'Fonograme administrate'],
  },
  {
    id: 'ucmr-ada',
    name: 'UCMR-ADA',
    fullName: 'Uniunea Compozitorilor și Muzicologilor din România',
    fields: ['Autor / compozitor / textier', 'Repertoriu / opere administrate', 'Pseudonim / nume de scenă'],
  },
  {
    id: 'credidam',
    name: 'CREDIDAM',
    fullName: 'Centrul Român pentru Administrarea Drepturilor Artiștilor Interpreți',
    fields: ['Artist interpret sau executant', 'Categorie artist / instrument', 'Înregistrări / interpretări administrate'],
  },
];

function input(overrides: Partial<ProxyPdfInput> = {}): ProxyPdfInput {
  const society = societies[0]!;
  return {
    societyId: society.id,
    societyName: society.name,
    societyFullName: society.fullName,
    member: {name: 'Ștefan Țicău', memberNumber: 'P-1042'},
    assembly: {
      title: 'Adunarea Generală Ordinară 2026',
      date: '2026-12-20T10:00:00+02:00',
      place: 'București, Sala Mare',
      proxyDeadline: '2026-12-15T15:00:00+02:00',
    },
    holderName: 'Ioana Popescu',
    agenda: [
      {order: 1, title: 'Aprobarea bugetului', choice: 'for'},
      {order: 2, title: 'Raportul cenzorilor', choice: 'against'},
      {order: 3, title: 'Descărcarea de gestiune', choice: 'abstain'},
      {order: 4, title: 'Alegerea comisiei de numărare', choice: null},
    ],
    now: new Date('2026-12-12T12:00:00Z'),
    ...overrides,
  };
}

type TextItem = {str: string; transform: number[]; width: number; hasEOL?: boolean};

async function extract(bytes: Uint8Array) {
  const pdf = await getDocument({data: new Uint8Array(bytes), useSystemFonts: true, verbosity: 0}).promise;
  const pages: {text: string; items: TextItem[]}[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    const items = (content.items as TextItem[]).filter(item => typeof item.str === 'string');
    pages.push({text: items.map(item => item.str).join(''), items});
  }
  return pages;
}

function embeddedFontNames(doc: PDFDocument) {
  const names: string[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(PDFName.of('Type')) !== PDFName.of('FontDescriptor')) continue;
    if (!object.has(PDFName.of('FontFile2'))) continue;
    const name = object.get(PDFName.of('FontName'));
    if (name instanceof PDFName) names.push(name.decodeText());
  }
  return names;
}

// Line wrapping makes the exact spacing unpredictable, so compare without whitespace.
const squash = (value: string) => value.replace(/\s+/g, '');

describe('renderProxyPdf', () => {
  for (const society of societies) {
    test(`${society.name}: valid A4 PDF with embedded font and filled fields`, async () => {
      const result = await renderProxyPdf(input({
        societyId: society.id,
        societyName: society.name,
        societyFullName: society.fullName,
      }));
      expect(new TextDecoder().decode(result.bytes.slice(0, 5))).toBe('%PDF-');
      expect(result.isOfficialTemplate).toBe(false);
      expect(result.templateVersion).toBe(proxyTemplates[society.id]!.templateVersion);

      const parsed = await PDFDocument.load(result.bytes);
      expect(parsed.getPageCount()).toBe(1);
      const {width, height} = parsed.getPage(0).getSize();
      expect(width).toBeCloseTo(A4.width, 1);
      expect(height).toBeCloseTo(A4.height, 1);

      // Fonts are embedded (subset TrueType with a font file), not left to the viewer.
      const descriptors = embeddedFontNames(parsed);
      expect(descriptors.some(name => /^DejaVuSans-\d+$/.test(name))).toBe(true);
      expect(descriptors.some(name => /^DejaVuSans-Bold-\d+$/.test(name))).toBe(true);

      const [page] = await extract(result.bytes);
      const text = squash(page!.text);
      expect(text).toContain(squash(society.name));
      expect(text).toContain(squash('Ștefan Țicău'));
      expect(text).toContain('P-1042');
      expect(text).toContain(squash('Ioana Popescu'));
      expect(text).toContain(squash('Adunarea Generală Ordinară 2026'));
      expect(text).toContain(squash('20 decembrie 2026'));
      expect(text).toContain(squash('Model orientativ, verifică formularul oficial al societății'));
      expect(text).toContain(squash('Păstrează o copie pentru tine'));
      expect(text).toContain(squash('Trimite-o mandatarului tău până la 15 decembrie 2026'));
      for (const label of ['Pentru', 'Împotrivă', 'Abținere', 'Fără instrucțiune']) {
        expect(text).toContain(squash(label));
      }
      for (const field of society.fields) expect(text).toContain(squash(field));
      expect(text).toContain(squash(`șablon ${society.id} ${proxyTemplates[society.id]!.templateVersion}`));
      expect(text).toContain(squash('Model orientativ, nu formularul oficial'));
      expect(text).toContain(squash('Obiectul mandatului: toate punctele de pe ordinea de zi'));
    });
  }

  test('Romanian diacritics survive in both comma-below and cedilla forms', async () => {
    const result = await renderProxyPdf(input({
      member: {name: 'ăâîșț ĂÂÎȘȚ şţ ŞŢ', memberNumber: null},
      holderName: 'Țicău Șerban-Mihăiță Ştefan',
    }));
    const [page] = await extract(result.bytes);
    const text = page!.text;
    expect(squash(text)).toContain('ăâîșțĂÂÎȘȚşţŞŢ');
    expect(squash(text)).toContain('ȚicăuȘerban-MihăițăŞtefan');
  });

  test('long holder names and agenda titles wrap inside the margins', async () => {
    const unbroken = 'Constantinescu'.repeat(7);
    const result = await renderProxyPdf(input({
      holderName: `${unbroken} ${'Alexandru-Gheorghe '.repeat(5)}`.trim().slice(0, 100),
      agenda: [{order: 1, title: 'Punct '.repeat(60) + 'X'.repeat(80), choice: 'for'}],
    }));
    const pages = await extract(result.bytes);
    expect(pages.length).toBeLessThanOrEqual(2);
    for (const page of pages) {
      for (const item of page.items) {
        const right = item.transform[4]! + item.width;
        expect(right).toBeLessThanOrEqual(A4.width - 50 + 1);
        expect(item.transform[4]!).toBeGreaterThanOrEqual(50 - 1);
      }
    }
    expect(squash(pages[0]!.text)).toContain(squash(unbroken));
  });

  test('wrapText breaks a word that is wider than the line', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont('Helvetica');
    const lines = wrapText('A'.repeat(200), font, 10, 100);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('A'.repeat(200));
    for (const line of lines) expect(font.widthOfTextAtSize(line, 10)).toBeLessThanOrEqual(100);
  });

  test('a maximal agenda uses at most two pages', async () => {
    const agenda = Array.from({length: maxAgendaItems}, (_, index) => ({
      order: index + 1,
      title: `Punct ${index + 1}: ` + 'Aprobarea rapoartelor și a modificărilor statutare. '.repeat(5),
      choice: (['for', 'against', 'abstain', null] as const)[index % 4]!,
    }));
    const result = await renderProxyPdf(input({agenda, holderName: 'Ț'.repeat(100)}));
    const parsed = await PDFDocument.load(result.bytes);
    expect(parsed.getPageCount()).toBeLessThanOrEqual(2);
    for (const page of parsed.getPages()) {
      expect(page.getSize().width).toBeCloseTo(A4.width, 1);
      expect(page.getSize().height).toBeCloseTo(A4.height, 1);
    }
  }, 20000);

  test('missing profile values become lines to fill in by hand', async () => {
    const result = await renderProxyPdf(input({member: {name: null, memberNumber: null}}));
    const [page] = await extract(result.bytes);
    expect(page!.text).toContain('....................');
  });

  test('metadata carries no member or holder name', async () => {
    const result = await renderProxyPdf(input());
    const parsed = await PDFDocument.load(result.bytes);
    const meta = [parsed.getTitle(), parsed.getAuthor(), parsed.getSubject(), parsed.getKeywords()].join(' ');
    expect(meta).not.toContain('Țicău');
    expect(meta).not.toContain('Popescu');
  });

  test('unsupported characters are replaced instead of breaking the PDF', async () => {
    const result = await renderProxyPdf(input({holderName: 'Ioana 😀 Popescu\u0000\n猫'}));
    const parsed = await PDFDocument.load(result.bytes);
    expect(parsed.getPageCount()).toBe(1);
  });
});

describe('validateProxyPdfRequest', () => {
  const valid = {assemblyId: 'a1', holderName: 'Ioana Popescu', instructions: {x: 'for', y: 'none'}};

  test('accepts a valid body and defaults keepCopy to false', () => {
    const parsed = validateProxyPdfRequest(valid);
    expect(typeof parsed).toBe('object');
    expect(parsed).toMatchObject({assemblyId: 'a1', holderName: 'Ioana Popescu', keepCopy: false});
  });

  test.each([
    [null, 'Cererea nu este validă.'],
    [{...valid, assemblyId: ''}, 'Lipsește adunarea.'],
    [{...valid, holderName: 'A'}, 'Scrie numele mandatarului.'],
    [{...valid, holderName: 'A'.repeat(101)}, 'Numele mandatarului poate avea cel mult 100 de caractere.'],
    [{...valid, instructions: {x: 'maybe'}}, 'Instrucțiunile de vot nu sunt valide.'],
    [{...valid, instructions: [1]}, 'Instrucțiunile de vot nu sunt valide.'],
    [{...valid, keepCopy: 'yes'}, 'Cererea nu este validă.'],
  ])('rejects %p', (body, message) => {
    expect(validateProxyPdfRequest(body)).toBe(message);
  });
});

describe('POST /api/member/proxy/pdf', () => {
  let cookie = '';
  const route = proxyPdfRoutes['/api/member/proxy/pdf'].POST;
  const call = (body: unknown, headers: Record<string, string> = {}) =>
    route(new Request('http://localhost/api/member/proxy/pdf', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(cookie ? {Cookie: cookie} : {}), ...headers},
      body: JSON.stringify(body),
    }));
  let itemIds: string[] = [];

  const previousEnv = {dataDir: Bun.env.PGLITE_DATA_DIR, databaseUrl: Bun.env.DATABASE_URL};

  beforeAll(async () => {
    Bun.env.PGLITE_DATA_DIR = 'memory://';
    delete Bun.env.DATABASE_URL;
    await closeDatabase();
    const db = await ensureDatabase();
    itemIds = (await db.query<{id: string}>(
      `SELECT id FROM agenda_item WHERE assembly_id = 'upfr-aga-2026' AND status = 'approved' ORDER BY order_index`,
    )).map(row => row.id);

    const session = await memberApiRoutes['/api/member/session'].POST(new Request('http://localhost/api/member/session', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        consent: true,
        name: 'Ștefan Țicău',
        societies: ['upfr'],
        memberNumbers: {upfr: 'P-1042'},
      }),
    }));
    cookie = (session.headers.get('set-cookie') ?? '').split(';')[0]!;

    await db.query(`
      INSERT INTO assembly (id, society_id, title, date, place, status)
      VALUES ('credidam-aga-test', 'credidam', 'Adunarea CREDIDAM (test)', '2027-02-01T10:00:00Z', 'Online', 'upcoming')
      ON CONFLICT (id) DO NOTHING
    `);
  });

  afterAll(async () => {
    await closeDatabase();
    // Leave the process as other test files expect to find it.
    if (previousEnv.dataDir === undefined) delete Bun.env.PGLITE_DATA_DIR;
    else Bun.env.PGLITE_DATA_DIR = previousEnv.dataDir;
    if (previousEnv.databaseUrl !== undefined) Bun.env.DATABASE_URL = previousEnv.databaseUrl;
  });

  test('requires a member session', async () => {
    const saved = cookie;
    cookie = '';
    const response = await call({assemblyId: 'upfr-aga-2026', holderName: 'Ioana Popescu'});
    cookie = saved;
    expect(response.status).toBe(401);
  });

  test('requires a JSON content type', async () => {
    const response = await call({assemblyId: 'upfr-aga-2026', holderName: 'Ioana Popescu'}, {'Content-Type': 'text/plain'});
    expect(response.status).toBe(415);
  });

  test('returns an attachment PDF and stores nothing by default', async () => {
    expect(itemIds.length).toBeGreaterThan(0);
    const db = await getDatabase();
    const response = await call({
      assemblyId: 'upfr-aga-2026',
      society: 'UPFR',
      holderName: 'Ioana Popescu',
      instructions: {[itemIds[0]!]: 'for'},
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename="procura-upfr-2027-03-\d\d\.pdf"$/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    const [page] = await extract(bytes);
    expect(squash(page!.text)).toContain(squash('Ștefan Țicău'));
    expect(page!.text).toContain('P-1042');
    expect((await db.query('SELECT 1 FROM proxy_form')).length).toBe(0);
  });

  test('keepCopy stores only the unsigned prepared record', async () => {
    const db = await getDatabase();
    const response = await call({
      assemblyId: 'upfr-aga-2026',
      holderName: 'Ioana Popescu',
      instructions: {[itemIds[0]!]: 'against', [itemIds[1]!]: 'none'},
      keepCopy: true,
    });
    expect(response.status).toBe(200);
    const rows = await db.query<{holder_name: string; instructions: unknown}>('SELECT holder_name, instructions FROM proxy_form');
    expect(rows.length).toBe(1);
    expect(rows[0]!.holder_name).toBe('Ioana Popescu');
    const stored = typeof rows[0]!.instructions === 'string' ? JSON.parse(rows[0]!.instructions) : rows[0]!.instructions;
    expect(stored).toEqual({[itemIds[0]!]: 'against'});

    // No column anywhere can hold a file: the PDF (signed or not) is never persisted.
    const columns = await db.query<{table_name: string; column_name: string; data_type: string}>(`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_name = 'proxy_form'
    `);
    expect(columns.map(column => column.data_type)).not.toContain('bytea');
    expect(columns.map(column => column.column_name).join(' ')).not.toMatch(/pdf|file|signed/);
  });

  test('rejects an unknown assembly, a wrong society and foreign agenda items', async () => {
    expect((await call({assemblyId: 'nope', holderName: 'Ioana Popescu'})).status).toBe(404);
    const wrongSociety = await call({assemblyId: 'upfr-aga-2026', society: 'CREDIDAM', holderName: 'Ioana Popescu'});
    expect(wrongSociety.status).toBe(400);
    expect((await wrongSociety.json()).message).toBe('Societatea nu corespunde adunării.');
    const foreign = await call({assemblyId: 'upfr-aga-2026', holderName: 'Ioana Popescu', instructions: {other: 'for'}});
    expect(foreign.status).toBe(400);
  });

  test('only generates a proxy for a society the member belongs to', async () => {
    const response = await call({assemblyId: 'credidam-aga-test', holderName: 'Ioana Popescu'});
    expect(response.status).toBe(403);
    expect((await response.json()).message).toBe(
      'Nu ești membru al societății care organizează această adunare.',
    );
  });

  test('rate-limits repeated generation without writing anything extra', async () => {
    // Earlier tests used part of this member's bucket. Invalid bodies still pass
    // the auth/rate gate before validation, so they exercise the limit cheaply.
    let last: Response | null = null;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      last = await call({});
      if (last.status === 429) break;
      expect(last.status).toBe(400);
    }
    expect(last?.status).toBe(429);
    expect((await last!.json()).message).toBe('Ai generat prea multe procuri. Încearcă din nou mai târziu.');
    expect(last!.headers.get('retry-after')).toBe('3600');
  }, 15000);

  test('does not log request data when generation fails', async () => {
    const original = console.error;
    const logged: unknown[][] = [];
    console.error = (...args: unknown[]) => { logged.push(args); };
    try {
      await call({assemblyId: 'nope', holderName: 'Ioana Popescu'});
    } finally {
      console.error = original;
    }
    expect(JSON.stringify(logged)).not.toContain('Popescu');
  });
});
