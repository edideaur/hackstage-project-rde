import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {closeDatabase, ensureDatabase, type Database} from './db';
import {buildPack, loadPackData} from './submission-pack';
import {submissionPackApiRoutes} from './submission-pack-api';
import {getSocietyRequirements, overrideSocietyRequirements, type SocietyRequirements} from './society-requirements';
import {createZip, readZip} from './zip-store';

// Building PDFs and extracting their text is slower than the 5 s default.
const slowTest = (name: string, fn: () => void | Promise<unknown>) => test(name, fn, 20_000);

const previousDir = Bun.env.PGLITE_DATA_DIR;
let db: Database;

const NAMED_ONE = 'Ștefan Țurcanu';
const NAMED_TWO = 'Ioana Mărgărit';
const ANON_ONE = 'Zorica Anonimescu';
const ANON_TWO = 'Vasile Secretoiu';
const PROPOSER = 'Păun Propunătorescu';
const STATUTE_QUOTE = 'propunerile necesită susținerea a cel puțin trei membri';

const requirementsWithThreshold = (threshold: number | null, citation = true): SocietyRequirements => ({
  ...getSocietyRequirements('upfr'),
  threshold,
  thresholdCitation: citation ? {document: 'test-statute', page: 4, quote: STATUTE_QUOTE} : null,
});

function cookie(token: string) {
  return {cookie: `quorum_member=${token}`};
}

async function addMember(id: string, name: string, token?: string) {
  await db.query('INSERT INTO member (id, name, language) VALUES ($1, $2, \'ro\')', [id, name]);
  if (token) {
    await db.query(
      `INSERT INTO member_session (token_hash, member_id, expires_at) VALUES ($1, $2, now() + interval '1 day')`,
      [createHash('sha256').update(token).digest('hex'), id],
    );
  }
}

async function back(proposalId: string, memberId: string, named: boolean) {
  await db.query('INSERT INTO backing (proposal_id, member_id, named) VALUES ($1, $2, $3)', [proposalId, memberId, named]);
}

const pack = (id: string, token: string, format = 'json') =>
  submissionPackApiRoutes['/api/member/proposals/pack'].GET(
    new Request(`http://localhost/api/member/proposals/pack?id=${id}&format=${format}`, {headers: token ? cookie(token) : {}}),
  );
const prepare = (proposalId: string, token: string) =>
  submissionPackApiRoutes['/api/member/proposals/pack/prepared'].POST(
    new Request('http://localhost/api/member/proposals/pack/prepared', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...cookie(token)},
      body: JSON.stringify({proposalId}),
    }),
  );

async function pdfText(bytes: Uint8Array) {
  const document = await getDocument({data: new Uint8Array(bytes), useSystemFonts: false}).promise;
  let text = '';
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    text += content.items.map(item => ('str' in item ? item.str : '')).join(' ') + '\n';
  }
  return text;
}

/** Decoded text of every file in the ZIP, PDFs via text extraction. */
async function zipText(zip: Uint8Array) {
  const decoder = new TextDecoder();
  const texts: string[] = [];
  for (const entry of readZip(zip)) {
    texts.push(entry.name);
    texts.push(entry.name.endsWith('.pdf') ? await pdfText(entry.data) : decoder.decode(entry.data));
  }
  return texts.join('\n');
}

beforeAll(async () => {
  Bun.env.PGLITE_DATA_DIR = 'memory://';
  await closeDatabase();
  db = await ensureDatabase();

  await addMember('t-proposer', PROPOSER, 'tok-proposer');
  await addMember('t-other', 'Altcineva', 'tok-other');
  await addMember('t-named-1', NAMED_ONE);
  await addMember('t-named-2', NAMED_TWO);
  await addMember('t-anon-1', ANON_ONE);
  await addMember('t-anon-2', ANON_TWO);

  await db.query(
    `INSERT INTO document (id, society_id, title, type, source_url) VALUES ('test-statute', 'upfr', 'Statut de test', 'statute', 'https://example.test/statut.pdf')`,
  );
  await db.query(
    `INSERT INTO chunk (id, document_id, page, section, text) VALUES ('test-statute-p4', 'test-statute', 4, '5.1', $1)`,
    [`Art. 5.1. Conform statutului de test, ${STATUTE_QUOTE} înainte de adunare.`],
  );

  for (const id of ['pack-ready', 'pack-below', 'pack-unknown']) {
    await db.query(
      `INSERT INTO proposal (id, society_id, title, summary, rationale, sources, status, proposer_id, is_sample)
       VALUES ($1, 'upfr', $2, 'Rezumat cu diacritice: ăâîșț.', 'Motivare: ședință, țară, înțelegere.', $3, 'open', 't-proposer', false)`,
      [id, `Propunere ${id}`, JSON.stringify([{label: 'Sursă', url: 'https://example.test/sursa'}])],
    );
    await back(id, 't-named-1', true);
    await back(id, 't-named-2', true);
    await back(id, 't-anon-1', false);
    await back(id, 't-anon-2', false);
  }
  // The seeded demo proposal: its own threshold (20) is explicitly demonstrative,
  // not the statutory one, so it must never drive readiness.
  await db.query(
    `INSERT INTO proposal (id, society_id, title, summary, rationale, sources, status, proposer_id, threshold, threshold_note, is_sample)
     VALUES ('pack-demo', 'upfr', 'Propunere demonstrativă', 'Rezumat demonstrativ.', 'Motivare demonstrativă.', '[]', 'open', 't-proposer', 20,
             'Prag demonstrativ ales pentru exemplu. Pragul real din statutul UPFR este de confirmat.', true)`,
  );
  await back('pack-demo', 't-named-1', true);
  await db.query('DELETE FROM backing WHERE proposal_id = $1 AND member_id = $2', ['pack-below', 't-anon-2']);
  await db.query('DELETE FROM backing WHERE proposal_id = $1 AND member_id = $2', ['pack-below', 't-anon-1']);
  // A source URL with no spaces must wrap instead of running off the A4 page.
  await db.query(
    `INSERT INTO proposal (id, society_id, title, summary, rationale, sources, status, proposer_id, is_sample)
     VALUES ('pack-long', 'upfr', 'Propunere cu link lung', 'Rezumat.', 'Motivare.', $1, 'open', 't-proposer', false)`,
    [JSON.stringify([{label: 'Sursă lungă', url: `https://example.test/${'a'.repeat(400)}`}])],
  );
  await back('pack-long', 't-named-1', true);
  await back('pack-long', 't-named-2', true);
  await back('pack-long', 't-anon-1', false);
});

afterAll(async () => {
  await closeDatabase();
  if (previousDir === undefined) delete Bun.env.PGLITE_DATA_DIR;
  else Bun.env.PGLITE_DATA_DIR = previousDir;
});

describe('submission pack content', () => {
  slowTest('names only opted-in backers and never anonymous ones, anywhere in the ZIP', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const data = await loadPackData(db, 'pack-ready');
      expect(data?.readiness).toBe('ready');
      expect(data?.backers).toMatchObject({total: 4, anonymous: 2});
      expect(data?.backers.named.map(backer => backer.name).sort()).toEqual([NAMED_TWO, NAMED_ONE].sort());

      const built = await buildPack(data!);
      const text = await zipText(built.zip);
      expect(text).toContain(NAMED_ONE);
      expect(text).toContain(NAMED_TWO);
      expect(text).not.toContain(ANON_ONE);
      expect(text).not.toContain(ANON_TWO);
      expect(text).not.toContain('Anonimescu');
      expect(text).toContain('2 membri susțin propunerea și au ales să nu fie numiți');
      expect(text).toContain('susținută de 4 membri');
      // The requested action and the rationale are both in the proposal file.
      expect(text).toContain('Acțiunea solicitată');
      expect(text).toContain('Solicităm adunării generale să dezbată');
      expect(text).toContain('Motivare');
      expect(text).toContain('Sursă: https://example.test/sursa');
      expect(text).toContain('Versiune pachet: 1');
      // The cover letter alone does not name anyone.
      const cover = await pdfText(built.coverPdf);
      expect(cover).not.toContain(ANON_ONE);
      expect(cover).not.toContain(NAMED_ONE);
    } finally {
      restore();
    }
  });

  slowTest('each society has its own requirements and no invented threshold is official', () => {
    for (const id of ['upfr', 'ucmr-ada', 'credidam']) {
      const requirements = getSocietyRequirements(id);
      expect(requirements.societyId).toBe(id);
      expect(requirements.threshold).toBeNull();
      expect(requirements.thresholdCitation).toBeNull();
      expect(requirements.submissionChecklist.every(item => item.confirmed === false)).toBe(true);
      expect(requirements.deadlineNote).toContain('de confirmat din statut');
      expect(requirements.coverLetterFormat.confirmed).toBe(false);
    }
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      expect(getSocietyRequirements('upfr').threshold).toBe(3);
      expect(getSocietyRequirements('ucmr-ada').threshold).toBeNull();
    } finally {
      restore();
    }
    expect(getSocietyRequirements('upfr').threshold).toBeNull();
  });

  slowTest('the demo proposal threshold is not presented as the statutory threshold', async () => {
    const data = (await loadPackData(db, 'pack-demo'))!;
    expect(data.proposal.id).toBe('pack-demo');
    expect(data.threshold.state).toBe('unknown');
    expect(data.readiness).toBe('preview');
    expect(data.previewReasons.join(' ')).toContain('de confirmat din statut');
    const status = await (await pack('pack-demo', 'tok-proposer')).json();
    expect(status.threshold).toMatchObject({state: 'unknown', value: null});
    expect(status.readiness).toBe('preview');
    // No file may be downloaded from a demonstrably unconfirmed threshold.
    expect((await pack('pack-demo', 'tok-proposer', 'zip')).status).toBe(409);
  });

  slowTest('a withdrawn or un-named backer disappears from the pack', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      await db.query(`UPDATE backing SET named = false WHERE proposal_id = 'pack-ready' AND member_id = 't-named-2'`);
      const text = await zipText((await buildPack((await loadPackData(db, 'pack-ready'))!)).zip);
      expect(text).not.toContain(NAMED_TWO);
      expect(text).toContain(NAMED_ONE);
      await db.query(`UPDATE backing SET named = true WHERE proposal_id = 'pack-ready' AND member_id = 't-named-2'`);
    } finally {
      restore();
    }
  });

  slowTest('below the threshold the pack is a labelled preview, never ready', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const data = (await loadPackData(db, 'pack-below'))!;
      expect(data.backers.total).toBe(2);
      expect(data.readiness).toBe('preview');
      const built = await buildPack(data);
      expect(built.readiness).toBe('preview');
      expect(built.zipFileName).toStartWith('previzualizare-');
      expect(built.fileNames.every(name => name.startsWith('PREVIZUALIZARE-'))).toBe(true);
      const text = await zipText(built.zip);
      expect(text).toContain('PREVIZUALIZARE');
      expect(text).not.toContain('PREGĂTIT');
      // The route never serves a file below the threshold.
      const refused = await pack('pack-below', 'tok-proposer', 'zip');
      expect(refused.status).toBe(409);
      const body = await refused.json();
      expect(body).toMatchObject({readiness: 'preview'});
      expect(body.message).toContain('pragul statutar nu este confirmat și atins');
      expect((await pack('pack-below', 'tok-proposer', 'cover')).status).toBe(409);
    } finally {
      restore();
    }
  });

  slowTest('an unknown threshold (the shipped placeholder) is preview only', async () => {
    expect(getSocietyRequirements('upfr').threshold).toBeNull();
    const data = (await loadPackData(db, 'pack-unknown'))!;
    expect(data.threshold.state).toBe('unknown');
    expect(data.readiness).toBe('preview');
    const text = await zipText((await buildPack(data)).zip);
    expect(text).toContain('de confirmat din statut');
    expect(text).toContain('PREVIZUALIZARE');
  });

  slowTest('a threshold whose citation is missing or not found in the statute is preview only', async () => {
    let restore = overrideSocietyRequirements(requirementsWithThreshold(2, false));
    expect((await loadPackData(db, 'pack-ready'))?.readiness).toBe('preview');
    restore();
    restore = overrideSocietyRequirements({
      ...requirementsWithThreshold(2),
      thresholdCitation: {document: 'test-statute', page: 4, quote: 'text care nu apare în statut'},
    });
    expect((await loadPackData(db, 'pack-ready'))?.threshold.state).toBe('unverified');
    expect((await loadPackData(db, 'pack-ready'))?.readiness).toBe('preview');
    restore();
  });
});

describe('file validity', () => {
  slowTest('the ZIP reads back with valid CRCs and the expected entries', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const built = await buildPack((await loadPackData(db, 'pack-ready'))!);
      const entries = readZip(built.zip);
      expect(entries.map(entry => entry.name)).toEqual(built.fileNames);
      expect(entries.map(entry => entry.name)).toContain('01-scrisoare-de-insotire.pdf');
      expect(entries.every(entry => entry.data.length > 0)).toBe(true);
      const path = `${import.meta.dir}/.pack-test.zip`;
      await Bun.write(path, built.zip);
      try {
        const unzip = Bun.which('unzip');
        if (unzip) {
          const result = Bun.spawnSync([unzip, '-tq', path]);
          expect(result.exitCode).toBe(0);
        }
      } finally {
        await Bun.file(path).delete();
      }
    } finally {
      restore();
    }
  });

  slowTest('the ZIP writer round-trips arbitrary bytes and rejects corruption', () => {
    const data = new Uint8Array([0, 1, 2, 250, 255]);
    const zip = createZip([{name: 'a.bin', data}]);
    expect(readZip(zip)[0]?.data).toEqual(data);
    const broken = zip.slice();
    broken[30 + 'a.bin'.length] ^= 0xff;
    expect(() => readZip(broken)).toThrow('CRC');
  });

  slowTest('long unbroken URLs wrap inside the A4 text column', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const built = await buildPack((await loadPackData(db, 'pack-long'))!);
      const entry = readZip(built.zip).find(file => file.name === '02-propunere.pdf')!;
      const document = await getDocument({data: new Uint8Array(entry.data), useSystemFonts: false}).promise;
      let sawUrl = false;
      for (let number = 1; number <= document.numPages; number += 1) {
        const page = await document.getPage(number);
        const view = page.getViewport({scale: 1});
        expect(view.width).toBeCloseTo(595.28, 1);
        const content = await page.getTextContent();
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const left = item.transform[4];
          expect(left).toBeGreaterThanOrEqual(55);
          expect(left + item.width).toBeLessThanOrEqual(view.width - 55);
          if (item.str.startsWith('https://example.test/')) sawUrl = true;
        }
      }
      expect(sawUrl).toBe(true);
      const text = await pdfText(entry.data);
      expect(text).not.toContain('a'.repeat(400));
    } finally {
      restore();
    }
  });

  slowTest('PDFs open, have pages, embed a font and keep Romanian diacritics', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const built = await buildPack((await loadPackData(db, 'pack-ready'))!);
      for (const entry of readZip(built.zip).filter(file => file.name.endsWith('.pdf'))) {
        const parsed = await PDFDocument.load(entry.data);
        expect(parsed.getPageCount()).toBeGreaterThan(0);
        expect(new TextDecoder('latin1').decode(entry.data.subarray(0, 5))).toBe('%PDF-');
      }
      const text = await pdfText(built.coverPdf);
      expect(text).toContain(PROPOSER);
      expect(text).toContain('Păun Propunătorescu');
      expect(text).toContain('Doamnelor și domnilor');
      expect(await pdfText(readZip(built.zip).find(file => file.name.endsWith('03-sustinatori.pdf'))!.data)).toContain(NAMED_ONE);
      expect(await pdfText(readZip(built.zip).find(file => file.name.endsWith('02-propunere.pdf'))!.data)).toContain('ședință, țară, înțelegere');
    } finally {
      restore();
    }
  });
});

describe('endpoints', () => {
  slowTest('proposer only: 401 without a session, 403 for another member, 404 for an unknown proposal', async () => {
    expect((await pack('pack-ready', '')).status).toBe(401);
    expect((await pack('pack-ready', 'tok-other')).status).toBe(403);
    expect((await prepare('pack-ready', 'tok-other')).status).toBe(403);
    expect((await pack('nope', 'tok-proposer')).status).toBe(404);
    // A proposal without a proposer is never available, even to a signed-in member.
    expect((await pack('youtube-monitoring', 'tok-proposer')).status).toBe(403);
  });

  slowTest('preview: status JSON is not ready, zip is labelled, and "prepared" is refused', async () => {
    const status = await (await pack('pack-unknown', 'tok-proposer')).json();
    expect(status).toMatchObject({readiness: 'preview', isPreview: true, threshold: {state: 'unknown', value: null}});
    expect(status.backers).toEqual({total: 4, named: 2, anonymous: 2});
    const zip = await pack('pack-unknown', 'tok-proposer', 'zip');
    expect(zip.status).toBe(409);
    expect((await zip.json()).reasons.join(' ')).toContain('de confirmat din statut');
    const refused = await prepare('pack-unknown', 'tok-proposer');
    expect(refused.status).toBe(409);
    expect((await db.query('SELECT 1 FROM proposal_pack WHERE proposal_id = $1', ['pack-unknown'])).length).toBe(0);
  });

  slowTest('ready: download works and "prepared" records the pack and an audit row with ids only', async () => {
    const restore = overrideSocietyRequirements(requirementsWithThreshold(3));
    try {
      const status = await (await pack('pack-ready', 'tok-proposer')).json();
      expect(status).toMatchObject({readiness: 'ready', isPreview: false, packVersion: 1, threshold: {state: 'confirmed', value: 3}});
      expect(status.threshold.citation).toMatchObject({document: 'test-statute', page: 4});
      expect(status.lastPrepared).toBeNull();

      const cover = await pack('pack-ready', 'tok-proposer', 'cover');
      expect(cover.headers.get('Content-Type')).toBe('application/pdf');
      expect(new TextDecoder().decode(new Uint8Array(await cover.arrayBuffer()).subarray(0, 5))).toBe('%PDF-');

      const zip = await pack('pack-ready', 'tok-proposer', 'zip');
      expect(zip.status).toBe(200);
      expect(zip.headers.get('Content-Type')).toBe('application/zip');
      expect(zip.headers.get('Cache-Control')).toBe('no-store');
      expect(zip.headers.get('X-Pack-Status')).toBe('ready');
      expect(zip.headers.get('Content-Disposition')).toContain('pachet-depunere');

      const response = await prepare('pack-ready', 'tok-proposer');
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toMatchObject({status: 'prepared', packVersion: 1, backersTotal: 4, namedCount: 2});

      const rows = await db.query<{prepared_by: string; pack_version: number; backers_total: number; named_backer_ids: unknown}>(
        'SELECT prepared_by, pack_version, backers_total, named_backer_ids FROM proposal_pack WHERE proposal_id = $1', ['pack-ready'],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.prepared_by).toBe('t-proposer');
      expect(rows[0]!.pack_version).toBe(1);
      expect(rows[0]!.backers_total).toBe(4);
      const ids = (typeof rows[0]!.named_backer_ids === 'string' ? JSON.parse(rows[0]!.named_backer_ids) : rows[0]!.named_backer_ids) as string[];
      expect([...ids].sort()).toEqual(['t-named-1', 't-named-2']);

      const audits = await db.query<{actor: string; action: string; detail: unknown}>(
        `SELECT actor, action, detail FROM audit_log WHERE object_id = 'pack-ready' AND action LIKE 'proposal.pack.%' ORDER BY at`,
      );
      const prepared = audits.find(row => row.action === 'proposal.pack.prepared')!;
      expect(prepared.actor).toBe('member:t-proposer');
      const detail = typeof prepared.detail === 'string' ? JSON.parse(prepared.detail) : prepared.detail as Record<string, unknown>;
      expect(detail.packVersion).toBe(1);
      expect(detail.namedCount).toBe(2);
      expect([...(detail.namedBackerIds as string[])].sort()).toEqual(['t-named-1', 't-named-2']);
      expect(audits.some(row => row.action === 'proposal.pack.downloaded')).toBe(true);

      // Names are not stored a second time, and "submitted" is never recorded.
      const stored = JSON.stringify({rows, audits});
      for (const name of [NAMED_ONE, NAMED_TWO, ANON_ONE, ANON_TWO]) expect(stored).not.toContain(name);
      expect(stored.toLowerCase()).not.toContain('submitted');
      expect((await db.query(`SELECT 1 FROM audit_log WHERE action ILIKE '%submitted%'`)).length).toBe(0);

      const after = await (await pack('pack-ready', 'tok-proposer')).json();
      expect(after.lastPrepared).toMatchObject({id: body.packId, packVersion: 1, backersTotal: 4, namedCount: 2});
    } finally {
      restore();
    }
  });
});
