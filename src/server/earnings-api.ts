import {getRequestMember} from './member-api';

// Earnings are estimates read live from the tracking engine. Nothing here is
// written to the database: the response is built per request and not cached.
//
//   ENGINE_API_URL    base URL of the tracking engine. When unset, a clearly
//                     labelled mock is returned instead.
//   ENGINE_API_TOKEN  bearer token sent to the engine.
//
// Expected engine response for GET {ENGINE_API_URL}/earnings?member=<id>:
//   {"asOf": "2026-12-12", "currency": "RON",
//    "items": [{"society": "UPFR", "song": "Title", "amount": 1240.5}]}
// Swapping the URL and token changes the data with no code change.

const noStore = {'Cache-Control': 'no-store'};

export type EarningItem = {society: string; song: string; amount: number};

export type EarningsPayload = {
  isMock: boolean;
  asOf: string;
  currency: string;
  items: EarningItem[];
  totalsBySociety: Array<{society: string; amount: number}>;
  total: number;
};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function mockItems(): EarningItem[] {
  return [
    {society: 'UPFR', song: 'Piesa demonstrativă 1', amount: 840},
    {society: 'UPFR', song: 'Piesa demonstrativă 2', amount: 400},
    {society: 'UCMR-ADA', song: 'Piesa demonstrativă 1', amount: 860},
    {society: 'CREDIDAM', song: 'Piesa demonstrativă 1', amount: 410},
  ];
}

function summarize(items: EarningItem[]) {
  const bySociety = new Map<string, number>();
  for (const item of items) {
    bySociety.set(item.society, (bySociety.get(item.society) ?? 0) + item.amount);
  }
  return {
    totalsBySociety: [...bySociety].map(([society, amount]) => ({society, amount})),
    total: items.reduce((sum, item) => sum + item.amount, 0),
  };
}

function parseEngineItems(value: unknown): EarningItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: EarningItem[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null;
    const {society, song, amount} = entry as Record<string, unknown>;
    if (typeof society !== 'string' || typeof song !== 'string' || typeof amount !== 'number' || !Number.isFinite(amount)) {
      return null;
    }
    items.push({society, song, amount});
  }
  return items;
}

async function getEarnings(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const engineUrl = process.env.ENGINE_API_URL?.trim();
  const engineToken = process.env.ENGINE_API_TOKEN?.trim();

  if (!engineUrl) {
    const items = mockItems();
    const payload: EarningsPayload = {
      isMock: true,
      asOf: new Date().toISOString().slice(0, 10),
      currency: 'RON',
      items,
      ...summarize(items),
    };
    return json(payload);
  }

  try {
    const url = new URL('earnings', engineUrl.endsWith('/') ? engineUrl : `${engineUrl}/`);
    url.searchParams.set('member', member.id);
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(engineToken ? {Authorization: `Bearer ${engineToken}`} : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`engine responded ${response.status}`);
    const data = (await response.json()) as Record<string, unknown>;
    const items = parseEngineItems(data.items);
    if (!items) throw new Error('engine response has an unexpected shape');

    const payload: EarningsPayload = {
      isMock: false,
      asOf: typeof data.asOf === 'string' ? data.asOf : new Date().toISOString().slice(0, 10),
      currency: typeof data.currency === 'string' ? data.currency : 'RON',
      items,
      ...summarize(items),
    };
    return json(payload);
  } catch {
    // Never fall back to mock numbers when a real engine is configured.
    return json({message: 'Motorul de urmărire nu răspunde acum. Încearcă din nou mai târziu.'}, 502);
  }
}

export const earningsApiRoutes = {
  '/api/earnings': {GET: getEarnings},
};
