import {createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode} from 'react';
import {clearConsent, recordConsent} from './consent';
import {removePushOnSignOut} from './push-client';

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

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body ? {'Content-Type': 'application/json'} : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => null) as (T & {message?: string}) | null;
  if (!response.ok) {
    throw new ApiError(data?.message ?? 'Ceva nu a funcționat. Încearcă din nou.', response.status);
  }
  return data as T;
}

export function MemberSessionProvider({children}: {children: ReactNode}) {
  const [session, setSession] = useState<SessionState>(emptySession);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const result = await call<SessionState>('/api/member/session');
      setSession({member: result.member, memberships: result.memberships ?? []});
    } catch {
      setSession(emptySession);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const startSession = useCallback(async (input: {
    name: string;
    consent: boolean;
    societies: string[];
    memberNumbers: Record<string, string>;
  }) => {
    const result = await call<SessionState>('/api/member/session', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (input.consent) recordConsent();
    setSession({member: result.member, memberships: result.memberships ?? []});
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
    startSession,
    saveMemberships,
    signOut,
    deleteAccount,
    refresh,
  }), [session, isLoading, startSession, saveMemberships, signOut, deleteAccount, refresh]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useMemberSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useMemberSession must be used inside MemberSessionProvider');
  return value;
}
