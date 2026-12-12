import type {MessageKey} from './messages/ro';
import {ro} from './messages/ro';
import {en} from './messages/en';
import {hu} from './messages/hu';

export type Language = 'ro' | 'en' | 'hu';

export const languages = ['ro', 'en', 'hu'] as const;

export const defaultLanguage: Language = 'ro';

/** The member's choice survives refresh and works on signed-out screens too. */
export const languageStorageKey = 'quorum_member_language';

export const languageNames: Record<Language, string> = {
  ro: 'Română',
  en: 'English',
  hu: 'Magyar',
};

/** Astryx component catalogs. English is bundled by Astryx and needs no entry. */
export const astryxLocale: Record<Language, string> = {
  ro: 'ro-RO',
  en: 'en',
  hu: 'hu-HU',
};

/** Dates, numbers and money: Romanian, British English, Hungarian. */
/** Value written to `<html lang>`; these three tags are intentionally plain. */
export const htmlLang: Record<Language, string> = {ro: 'ro', en: 'en', hu: 'hu'};

export const intlLocale: Record<Language, string> = {
  ro: 'ro-RO',
  en: 'en-GB',
  hu: 'hu-HU',
};

export const catalogs: Record<Language, Record<MessageKey, string>> = {ro, en, hu};

export function isLanguage(value: unknown): value is Language {
  return value === 'ro' || value === 'en' || value === 'hu';
}

export function readStoredLanguage(): Language {
  try {
    const stored = globalThis.localStorage?.getItem(languageStorageKey);
    return isLanguage(stored) ? stored : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}

export function storeLanguage(language: Language) {
  try {
    globalThis.localStorage?.setItem(languageStorageKey, language);
  } catch {
    // Storage can be blocked; the React state still switches for this visit.
  }
}

/** Accept-Language value for member API calls, so server errors match the UI. */
export function acceptedLanguage(language: Language) {
  return intlLocale[language];
}

const currencyWord: Record<Language, string> = {ro: 'lei', en: 'lei', hu: 'lej'};

export function formatNumberFor(language: Language, value: number) {
  return new Intl.NumberFormat(intlLocale[language]).format(value);
}

export function formatMoneyFor(language: Language, value: number, currency: string) {
  if (currency.toUpperCase() === 'RON') {
    return `${formatNumberFor(language, value)} ${currencyWord[language]}`;
  }
  return new Intl.NumberFormat(intlLocale[language], {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDateFor(
  language: Language,
  value: string | Date,
  options: Intl.DateTimeFormatOptions = {day: 'numeric', month: 'long', year: 'numeric'},
) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(intlLocale[language], options).format(date);
}

export function formatDateTimeFor(language: Language, value: string | Date) {
  return formatDateFor(language, value, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Replaces `{name}` placeholders. Unknown placeholders stay visible, not blank. */
export function interpolate(template: string, values?: Record<string, string | number>) {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export function translate(
  language: Language,
  key: MessageKey,
  values?: Record<string, string | number>,
) {
  return interpolate(catalogs[language][key] ?? catalogs.ro[key] ?? key, values);
}
