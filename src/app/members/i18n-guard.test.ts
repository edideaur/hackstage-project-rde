import {describe, expect, test} from 'bun:test';
import {readdirSync, readFileSync} from 'node:fs';
import {basename, join} from 'node:path';

const membersDir = import.meta.dir;

function memberFiles(dir = membersDir): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return memberFiles(path);
    if (entry.name.endsWith('.test.ts')) return [];
    return /\.(tsx?|ts)$/.test(entry.name) ? [path] : [];
  });
}

const files = memberFiles();

// EDI-58 guard: member screen source must not carry Romanian UI copy inline.
// The catalogs live under src/app/i18n and are the only place with Romanian text.
// Pending EDI-58 second pass: the proxy delivery and e-sign UI landed after the
// extraction. Tracked in docs/i18n.md; remove this allowlist once localized.
const pendingLocalization = new Set(['proxy-form.tsx']);

const romanianPattern = /[ăâîșțĂÂÎȘȚ]/;
const romanianWords = /\b(Nu|Vezi|Se încarcă|Intră|toate|pentru|membru|adunare|Pagina|Contul|Înapoi)\b/;

describe('member i18n guardrails', () => {
  test('no Romanian UI literals are left in member screen source', () => {
    const offenders = files.filter(file => {
      if (pendingLocalization.has(basename(file))) return false;
      const source = readFileSync(file, 'utf8');
      return romanianPattern.test(source) || romanianWords.test(source);
    });
    expect(offenders).toEqual([]);
  });

  test('date and number formatting go through the locale helpers', () => {
    const offenders = files.filter(file => {
      const source = readFileSync(file, 'utf8');
      return source.includes("Intl.DateTimeFormat('ro-RO'") ||
        source.includes("Intl.NumberFormat('ro-RO'");
    });
    expect(offenders).toEqual([]);
  });

  test('the language switch is available from the shared member menu', () => {
    const source = readFileSync(join(membersDir, 'ui.tsx'), 'utf8');
    expect(source.includes('LanguageSelect')).toBe(true);
    expect(source.includes('app.language')).toBe(true);
    const app = readFileSync(join(membersDir, 'app.tsx'), 'utf8');
    expect(app.includes('<LanguageSelect')).toBe(true);
  });
});
