import {afterEach, beforeEach, describe, expect, test} from 'bun:test';
import type {Database} from './db';
import {escapeHtml, injectShareMeta, shareMetaForPath} from './share-meta';
import {
  addIntention,
  addMember,
  createTestDatabase,
  seedReportFixture,
} from './test-db';

const baseUrl = new URL('http://localhost:3000/');

const indexFixture = `<!doctype html>
<html lang="ro">
  <head>
    <meta charset="utf-8" />
    <title>Quorum</title>
    <meta name="description" content="Descriere veche" />
    <meta property="og:site_name" content="Quorum" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="/" />
    <meta property="og:title" content="Titlu vechi" />
    <meta property="og:description" content="Descriere veche" />
    <meta property="og:image" content="/icons/icon-512.png" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="Titlu vechi" />
    <meta name="twitter:description" content="Descriere veche" />
    <link rel="manifest" href="/manifest.webmanifest" />
  </head>
  <body><section id="root"></section></body>
</html>`;

let db: Database;

beforeEach(async () => {
  db = await createTestDatabase();
  await seedReportFixture(db);
});

afterEach(async () => {
  await db.close();
});

describe('escapeHtml', () => {
  test('escapes every HTML-significant character', () => {
    expect(escapeHtml(`<script href="x">'&'</script>`)).toBe(
      '&lt;script href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/script&gt;',
    );
  });
});

describe('injectShareMeta', () => {
  test('escapes values and fills every social tag without touching the PWA links', () => {
    const meta = {
      title: '<script>alert("x")</script> & "quotes"',
      description: 'Descriere <b>cu</b> \'ghilimele\'',
      image: 'http://localhost:3000/icons/icon-512.png',
      url: 'http://localhost:3000/members/assemblies/asm-1',
      type: 'article' as const,
      twitterCard: 'summary' as const,
    };
    const html = injectShareMeta(indexFixture, meta);

    expect(html).toContain('<title>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quotes&quot; · Quorum</title>');
    expect(html).toContain('<meta property="og:title" content="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quotes&quot;" />');
    expect(html).toContain('<meta property="og:description" content="Descriere &lt;b&gt;cu&lt;/b&gt; &#39;ghilimele&#39;" />');
    expect(html).toContain('<meta property="og:url" content="http://localhost:3000/members/assemblies/asm-1" />');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<meta name="twitter:card" content="summary" />');
    expect(html).toContain('<meta name="twitter:title" content="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quotes&quot;" />');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).not.toContain('Titlu vechi');
    expect(html).not.toContain('Descriere veche');
  });
});

describe('shareMetaForPath', () => {
  test('builds assembly metadata from public fields', async () => {
    const meta = await shareMetaForPath(db, '/members/assemblies/asm-1', baseUrl);
    expect(meta).not.toBeNull();
    expect(meta?.title).toBe('Adunarea Generală de test');
    expect(meta?.description).toContain('UPFR');
    expect(meta?.description).toContain('București');
    expect(meta?.description).toContain('2027');
    expect(meta?.url).toBe('http://localhost:3000/members/assemblies/asm-1');
    expect(meta?.type).toBe('article');
    expect(meta?.image).toBe('http://localhost:3000/icons/icon-512.png');
  });

  test('builds proposal metadata from title and public summary', async () => {
    const meta = await shareMetaForPath(db, '/members/proposals/prop-1', baseUrl);
    expect(meta?.title).toBe('Propunere de test');
    expect(meta?.description).toBe('UPFR · Rezumat');
    expect(meta?.url).toBe('http://localhost:3000/members/proposals/prop-1');
  });

  test('does not build proposal metadata for drafts or proposals in review', async () => {
    for (const status of ['draft', 'pending_review', 'rejected']) {
      await db.query(`UPDATE proposal SET status = $1 WHERE id = 'prop-1'`, [status]);
      expect(await shareMetaForPath(db, '/members/proposals/prop-1', baseUrl)).toBeNull();
    }
    await db.query(`UPDATE proposal SET status = 'open' WHERE id = 'prop-1'`);
    expect(await shareMetaForPath(db, '/members/proposals/prop-1', baseUrl)).not.toBeNull();
  });

  test('ignores query parameters and unknown pages', async () => {
    const meta = await shareMetaForPath(db, '/members/assemblies/asm-1?member=m1&choice=for', baseUrl);
    expect(meta?.url).toBe('http://localhost:3000/members/assemblies/asm-1');
    expect(meta?.url).not.toContain('choice');
    expect(await shareMetaForPath(db, '/members/report', baseUrl)).toBeNull();
    expect(await shareMetaForPath(db, '/members/assemblies/missing', baseUrl)).toBeNull();
  });

  test('never exposes a member name or a vote intention', async () => {
    await addMember(db, 'mem-private', 'Ana Confidențială');
    await addIntention(db, 'mem-private', 'item-1');
    await db.query(`UPDATE assembly SET title = 'Adunare cu <b>titlu</b>' WHERE id = 'asm-1'`);

    const meta = await shareMetaForPath(db, '/members/assemblies/asm-1', baseUrl);
    const injected = injectShareMeta(indexFixture, meta!);
    expect(injected).not.toContain('Ana Confidențială');
    expect(injected).not.toContain('mem-private');
    expect(injected).not.toContain('"choice"');
    expect(injected).not.toContain('<b>titlu</b>');
    expect(injected).toContain('&lt;b&gt;titlu&lt;/b&gt;');
  });
});
