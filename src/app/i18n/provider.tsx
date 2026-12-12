import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import roRO from '@astryxdesign/core/locales/ro-RO.generated.js';
import huHU from '@astryxdesign/core/locales/hu-HU.generated.js';
import {createContext, useContext, useMemo, type ReactNode} from 'react';
import {ApiError} from './api-error';
import {
  astryxLocale,
  catalogs,
  formatDateFor,
  formatDateTimeFor,
  formatMoneyFor,
  formatNumberFor,
  translate,
  type Language,
} from './core';
import type {MessageKey} from './messages/ro';

const astryxMessages = {'ro-RO': roRO, 'hu-HU': huHU};

const errorKeys: Record<string, MessageKey> = {
  session_required: 'error.signInRequired',
  invalid_request: 'error.invalidRequest',
  name_required: 'error.nameRequired',
  consent_required: 'error.invalidRequest',
  unknown_society: 'error.invalidRequest',
  too_many_societies: 'error.invalidRequest',
  agenda_item_missing: 'error.invalidRequest',
  agenda_item_not_found: 'error.notFound',
  agenda_item_not_published: 'error.notFound',
  choice_required: 'error.invalidRequest',
  proof_too_large: 'error.tooLarge',
  proof_type: 'error.invalidRequest',
  proof_missing: 'error.invalidRequest',
  rate_limited: 'error.tooMany',
  not_found: 'error.notFound',
};

export type Copy = {
  language: Language;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
  date: (value: string | null | undefined, fallback?: MessageKey) => string;
  dateTime: (value: string | null | undefined, fallback?: MessageKey) => string;
  number: (value: number) => string;
  money: (value: number, currency: string) => string;
  errorText: (cause: unknown) => string;
};

const CopyContext = createContext<Copy | undefined>(undefined);

export function CopyProvider({language, children}: {language: Language; children: ReactNode}) {
  const value = useMemo<Copy>(() => ({
    language,
    t: (key, values) => translate(language, key, values),
    date: (value, fallback = 'common.notConfirmed') => value
      ? formatDateFor(language, value) || translate(language, fallback)
      : translate(language, fallback),
    dateTime: (value, fallback = 'common.notConfirmed') => value
      ? formatDateTimeFor(language, value) || translate(language, fallback)
      : translate(language, fallback),
    number: value => formatNumberFor(language, value),
    money: (value, currency) => formatMoneyFor(language, value, currency),
    errorText: cause => {
      const code = cause instanceof ApiError ? cause.code : undefined;
      const key = code ? errorKeys[code] : undefined;
      if (key) return translate(language, key);
      if (language === 'ro' && cause instanceof Error && cause.message) return cause.message;
      return translate(language, 'common.errorGeneric');
    },
  }), [language]);

  return (
    <CopyContext.Provider value={value}>
      <InternationalizationProvider
        locale={astryxLocale[language]}
        messages={astryxMessages}>
        {children}
      </InternationalizationProvider>
    </CopyContext.Provider>
  );
}

export function useCopy() {
  const value = useContext(CopyContext);
  if (!value) throw new Error('useCopy must be used inside CopyProvider');
  return value;
}

export {catalogs};
export type {Language, MessageKey};
