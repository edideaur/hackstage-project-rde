import {describe, expect, test} from 'bun:test';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const membersDir = import.meta.dir;

function memberFiles(dir = membersDir): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return memberFiles(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

const files = memberFiles();

describe('member accessibility guardrails', () => {
  test('member screens do not use raw className hooks', () => {
    const offenders = files.filter(file => readFileSync(file, 'utf8').includes('className='));
    expect(offenders).toEqual([]);
  });

  test('member screens do not use raw div or span elements', () => {
    const offenders = files.filter(file => {
      const source = readFileSync(file, 'utf8');
      return source.includes('<div') || source.includes('<span');
    });
    expect(offenders).toEqual([]);
  });

  test('member screens use tokens instead of raw colors and pixels', () => {
    // Print sheets are the one place where physical print units and black ink
    // are the point; Astryx has no print stylesheet surface to use instead.
    const printSheets = new Set(['ballot-guide.tsx', 'proxy-print-sheet.tsx']);
    const offenders = files
      .filter(file => !printSheets.has(file.split('/').pop() ?? ''))
      .filter(file => {
        const source = readFileSync(file, 'utf8');
        return /#[0-9a-f]{3,8}\b/i.test(source) || /\b\d+px\b/.test(source);
      });
    expect(offenders).toEqual([]);
  });

  test('card grids fill their container and never shrink to one narrow column', () => {
    const offenders = files.filter(file => {
      const source = readFileSync(file, 'utf8');
      return source
        .split('\n')
        .filter(line => line.includes('<Grid'))
        .some(line => !line.includes('width="100%"'));
    });
    expect(offenders).toEqual([]);
  });

  test('vote choices use radios and announce the saved choice in text', () => {
    const source = readFileSync(join(membersDir, 'pages/assembly.tsx'), 'utf8');
    expect(source.includes('<RadioList')).toBe(true);
    expect(source.includes("'assembly.choiceSaved'")).toBe(true);
    expect(source.includes('role="status"')).toBe(true);
  });
});
