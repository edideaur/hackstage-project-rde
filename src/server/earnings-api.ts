import {getDatabase} from './db';
import {getRequestMember} from './member-api';
import {loadUncountedViews} from './engine-demo-api';
import {
  connectEngineLink,
  disconnectEngineLink,
  memberEarnings,
} from './engine-pilot';
import {DEMO_SONG} from '../engine/youtube-groups';

const noStore = {'Cache-Control': 'no-store'};

async function uncountedForDemo() {
  const isrc = Bun.env.ENGINE_DEMO_ISRC?.trim() || DEMO_SONG.isrc;
  try {
    return await loadUncountedViews(isrc);
  } catch {
    return null;
  }
}

type EarningRow = {
  society: string;
  song: string;
  amount: number;
  status?: string;
};

type EngineEarnings = {
  asOf?: string;
  currency?: string;
  total?: number;
  rows?: EarningRow[];
};

const mockEarnings: EngineEarnings = {
  currency: 'RON',
  total: 2510,
  rows: [
    {society: 'UPFR', song: 'Piesa demonstrativă', amount: 1240, status: 'estimate'},
    {society: 'UCMR-ADA', song: 'Piesa demonstrativă', amount: 860, status: 'estimate'},
    {society: 'CREDIDAM', song: 'Piesa demonstrativă', amount: 410, status: 'estimate'},
  ],
};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

async function earnings(request: Request) {
  const db = await getDatabase();
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Intră în cont ca să vezi estimarea pentru tine.'}, 401);

  const uncounted = await uncountedForDemo();
  const baseUrl = Bun.env.ENGINE_API_URL?.trim();
  if (!baseUrl) {
    return json({
      isMock: true,
      connected: false,
      asOf: new Date().toISOString().slice(0, 10),
      currency: mockEarnings.currency,
      total: mockEarnings.total,
      rows: mockEarnings.rows,
      uncounted,
      note: 'Date demonstrative până la conectarea motorului de urmărire. Nu sunt sume confirmate de societate.',
    });
  }

  const url = new URL('/api/member-earnings', baseUrl);
  url.searchParams.set('memberId', member.id);
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...(Bun.env.ENGINE_API_TOKEN ? {Authorization: `Bearer ${Bun.env.ENGINE_API_TOKEN}`} : {}),
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    return json({message: 'Motorul de urmărire nu a răspuns. Încearcă din nou.'}, 502);
  }

  const data = await response.json() as EngineEarnings;
  return json({
    isMock: false,
    connected: true,
    asOf: data.asOf ?? new Date().toISOString().slice(0, 10),
    currency: data.currency ?? 'RON',
    total: typeof data.total === 'number' ? data.total : (data.rows ?? []).reduce((sum, row) => sum + row.amount, 0),
    rows: Array.isArray(data.rows) ? data.rows : [],
    uncounted,
    note: 'Estimare din datele de monitorizare. Nu este o sumă confirmată de societate.',
  });
}

// EDI-67 pilot endpoints. The member session is exchanged for a short-lived,
// member-scoped engine token server-side; the app stores only its hash and
// never persists an earnings row.
async function engineSession(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Intră în cont ca să conectezi motorul de urmărire.'}, 401);

  const result = await connectEngineLink(member.id);
  if (!result.ok) return json({message: result.message}, result.status);
  return json({
    connected: true,
    mode: result.mode,
    scopes: result.scopes,
    expiresAt: result.expiresAt,
  });
}

async function memberEarningsView(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Intră în cont ca să vezi estimarea pentru tine.'}, 401);

  const snapshot = await memberEarnings(member.id);
  const uncounted = await uncountedForDemo();
  return json({...snapshot, uncounted});
}

async function disconnectEngine(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Intră în cont ca să deconectezi motorul de urmărire.'}, 401);

  const revoked = await disconnectEngineLink(member.id);
  return json({
    connected: false,
    revoked,
    note: 'Motorul de urmărire a fost deconectat. Nu mai cerem estimări pentru contul tău.',
  });
}

export const earningsApiRoutes = {
  '/api/earnings': {GET: earnings},
  '/api/engine/session': {POST: engineSession},
  '/api/member-earnings': {GET: memberEarningsView},
  '/api/member/engine-link': {DELETE: disconnectEngine},
};
