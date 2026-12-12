import {createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode} from 'react';
import {ApiError} from '../i18n/api-error';
import {
  acceptedLanguage,
  htmlLang,
  isLanguage,
  readStoredLanguage,
  storeLanguage,
  translate,
  type Language,
} from '../i18n/core';
import {clearConsent, recordConsent} from './consent';
import {removePushOnSignOut} from './push-client';

export {ApiError};

export type MemberProfile = {
  id: string;
  phone: string | null;
  name: string | null;
  language: string;
  consentAt: string | null;
  consentVersion: string | null;
  createdAt: string;
};

export type DeletedAccountSummary = {
  member: number;
  memberships: number;
  intentions: number;
  backings: number;
  proxyForms: number;
  sessions: number;
  questions: number;
  feedback: number;
  events: number;
};

export type Membership = {
  societyId: string;
  societyName: string;
  memberNumber: string | null;
  status: string;
  // Added by EDI-48; absent from older payloads.
  rejectionReason?: string | null;
  verifiedAt?: string | null;
  proof?: {status: string; uploadedAt: string} | null;
};

type SessionState = {
  member: MemberProfile | null;
  memberships: Membership[];
};

type SessionContextValue = SessionState & {
  isLoading: boolean;
  isSignedIn: boolean;
  language: Language;
  setLanguage: (language: Language) => Promise<void>;
  startSession: (input: {
    name: string;
    consent: boolean;
    societies: string[];
    memberNumbers: Record<string, string>;
  }) => Promise<void>;
  saveMemberships: (societies: string[], memberNumbers: Record<string, string>) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (confirm: string) => Promise<DeletedAccountSummary>;
  refresh: () => Promise<void>;
};

const emptySession: SessionState = {member: null, memberships: []};
const SessionContext = createContext<SessionContextValue | undefined>(undefined);

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body ? {'Content-Type': 'application/json'} : {}),
      'Accept-Language': acceptedLanguage(readStoredLanguage()),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => null) as (T & {message?: string; code?: string}) | null;
  if (!response.ok) {
    throw new ApiError(
      data?.message ?? translate(readStoredLanguage(), 'common.errorGeneric'),
      response.status,
      data?.code,
    );
  }
  return data as T;
}

export function MemberSessionProvider({children}: {children: ReactNode}) {
  const [session, setSession] = useState<SessionState>(emptySession);
  const [isLoading, setIsLoading] = useState(true);
  const [language, setLanguageState] = useState<Language>(() => readStoredLanguage());

  function applyLanguage(next: Language) {
    setLanguageState(next);
    storeLanguage(next);
    document.documentElement.lang = htmlLang[next];
  }

  const refresh = useCallback(async () => {
    try {
      const result = await call<SessionState>('/api/member/session');
      setSession({member: result.member, memberships: result.memberships ?? []});
      // The profile language wins on a new device; signed-out screens keep the
      // localStorage choice.
      if (isLanguage(result.member?.language)) applyLanguage(result.member.language);
    } catch {
      setSession(emptySession);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setLanguage = useCallback(async (next: Language) => {
    const previous = language;
    applyLanguage(next);
    if (!session.member) return;
    try {
      await call<{language: Language}>('/api/member/language', {
        method: 'POST',
        body: JSON.stringify({language: next}),
      });
      setSession(current => current.member
        ? {...current, member: {...current.member, language: next}}
        : current);
    } catch (cause) {
      applyLanguage(previous);
      throw cause;
    }
  }, [language, session.member]);

  const startSession = useCallback(async (input: {
    name: string;
    consent: boolean;
    societies: string[];
    memberNumbers: Record<string, string>;
  }) => {
    const result = await call<SessionState>('/api/member/session', {
      method: 'POST',
      body: JSON.stringify({...input, language: readStoredLanguage()}),
    });
    if (input.consent) recordConsent();
    setSession({member: result.member, memberships: result.memberships ?? []});
    if (isLanguage(result.member?.language)) applyLanguage(result.member.language);
  }, []);

  const saveMemberships = useCallback(async (societies: string[], memberNumbers: Record<string, string>) => {
    const result = await call<SessionState>('/api/member/memberships', {
      method: 'POST',
      body: JSON.stringify({societies, memberNumbers}),
    });
    setSession({member: result.member, memberships: result.memberships ?? []});
  }, []);

  const signOut = useCallback(async () => {
    await removePushOnSignOut();
    await call('/api/member/logout', {method: 'POST'});
    setSession(emptySession);
  }, []);

  const deleteAccount = useCallback(async (confirm: string) => {
    await removePushOnSignOut();
    const result = await call<{ok: boolean; deleted: DeletedAccountSummary}>('/api/member/account', {
      method: 'DELETE',
      body: JSON.stringify({confirm}),
    });
    clearConsent();
    setSession(emptySession);
    return result.deleted;
  }, []);

  const value = useMemo<SessionContextValue>(() => ({
    ...session,
    isLoading,
    isSignedIn: session.member !== null,
    language,
    setLanguage,
    startSession,
    saveMemberships,
    signOut,
    deleteAccount,
    refresh,
  }), [session, isLoading, language, setLanguage, startSession, saveMemberships, signOut, deleteAccount, refresh]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useMemberSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useMemberSession must be used inside MemberSessionProvider');
  return value;
}
