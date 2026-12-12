import {describe, expect, test} from 'bun:test';
import {
  acceptedLanguage,
  astryxLocale,
  catalogs,
  formatDateFor,
  formatMoneyFor,
  formatNumberFor,
  htmlLang,
  interpolate,
  intlLocale,
  isLanguage,
  languageStorageKey,
  readStoredLanguage,
  storeLanguage,
  translate,
} from './core';
import {ro} from './messages/ro';
import {en} from './messages/en';
import {hu} from './messages/hu';

describe('message catalog parity', () => {
  const roKeys = Object.keys(ro).sort();

  test('English has every Romanian key and no extras', () => {
    expect(Object.keys(en).sort()).toEqual(roKeys);
  });

  test('Hungarian has every Romanian key and no extras', () => {
    expect(Object.keys(hu).sort()).toEqual(roKeys);
  });

  test('no catalog value is empty', () => {
    for (const language of ['ro', 'en', 'hu'] as const) {
      const empty = Object.entries(catalogs[language])
        .filter(([, value]) => value.trim().length === 0)
        .map(([key]) => key);
      expect(empty).toEqual([]);
    }
  });

  test('the same key really is translated', () => {
    expect(translate('ro', 'common.back')).toBe('Înapoi');
    expect(translate('en', 'common.back')).toBe('Back');
    expect(translate('hu', 'common.back')).toBe('Vissza');
  });
});

describe('interpolation', () => {
  test('fills named placeholders', () => {
    expect(interpolate('Salut, {name}', {name: 'Ana'})).toBe('Salut, Ana');
    expect(translate('en', 'home.backers', {count: 12})).toBe('12 backings');
  });

  test('keeps unknown placeholders visible instead of blanking them', () => {
    expect(interpolate('{known} and {unknown}', {known: 'x'})).toBe('x and {unknown}');
  });
});

describe('locale-aware formatting', () => {
  test('uses the Romanian, English and Hungarian date patterns', () => {
    expect(formatDateFor('ro', '2026-12-12')).toContain('decembrie');
    expect(formatDateFor('en', '2026-12-12')).toContain('December');
    expect(formatDateFor('hu', '2026-12-12')).toContain('december');
    expect(formatDateFor('ro', '2026-12-12')).not.toBe(formatDateFor('en', '2026-12-12'));
  });

  test('groups numbers per locale', () => {
    expect(formatNumberFor('ro', 12345)).toBe('12.345');
    expect(formatNumberFor('en', 12345)).toBe('12,345');
    expect(formatNumberFor('hu', 12345)).toMatch(/^12[\s\u00a0\u202f]345$/);
  });

  test('writes lei with the matching local word', () => {
    expect(formatMoneyFor('ro', 12345, 'RON')).toBe('12.345 lei');
    expect(formatMoneyFor('en', 12345, 'RON')).toBe('12,345 lei');
    expect(formatMoneyFor('hu', 12345, 'RON')).toMatch(/^12[\s\u00a0\u202f]345 lej$/);
  });

  test('keeps other currencies in Intl currency format', () => {
    expect(formatMoneyFor('en', 1000, 'EUR')).toContain('€');
  });

  test('locale identifiers match the Astryx, Intl and HTML expectations', () => {
    expect(htmlLang).toEqual({ro: 'ro', en: 'en', hu: 'hu'});
    expect(intlLocale).toEqual({ro: 'ro-RO', en: 'en-GB', hu: 'hu-HU'});
    expect(astryxLocale).toEqual({ro: 'ro-RO', en: 'en', hu: 'hu-HU'});
    expect(acceptedLanguage('en')).toBe('en-GB');
  });
});

describe('persisted language', () => {
  test('round-trips through localStorage and rejects unknown values', () => {
    const values = new Map<string, string>();
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });
    try {
      expect(readStoredLanguage()).toBe('ro');
      storeLanguage('hu');
      expect(values.get(languageStorageKey)).toBe('hu');
      expect(readStoredLanguage()).toBe('hu');
      storeLanguage('en');
      expect(readStoredLanguage()).toBe('en');
      values.set(languageStorageKey, 'de');
      expect(readStoredLanguage()).toBe('ro');
      expect(isLanguage('hu')).toBe(true);
      expect(isLanguage('de')).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: original});
    }
  });

  test('switching languages and back keeps the same message key intact', () => {
    const message = translate('ro', 'app.privacy');
    expect(translate('en', 'app.privacy')).not.toBe(message);
    expect(translate('hu', 'app.privacy')).not.toBe(message);
    expect(translate('ro', 'app.privacy')).toBe(message);
  });
});
