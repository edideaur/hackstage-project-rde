// EDI-43: an OpenAI-compatible local mock used by `bun run benchmark:mock`.
//
// It is deliberately deterministic and small: it parses the same prompts the
// real summary, neutrality-checker and Q&A code sends, and answers with JSON in
// the required shape. It proves the pipeline (wire format, JSON parsing,
// citation verification, fallback paths and latency measurement) works. It does
// NOT prove anything about a real model's quality: every answer comes from
// canned text, and `docs/ai-benchmark-mock.json` says so explicitly.
//
// Run it on its own:
//
//   MOCK_LLM_PORT=4319 bun ./scripts/mock-llm-server.ts
//   curl -s localhost:4319/health
//
// Modes (all optional):
//
//   MOCK_LLM_PORT               port (default 4319; 0 picks a free port)
//   MOCK_LLM_LATENCY_MS         artificial delay per request (default 0)
//   MOCK_LLM_FAILURE_RATE       0..1, share of requests that fail (default 0)
//   MOCK_LLM_FAIL_MODE          http | invalid-json | empty (default http)
//   MOCK_LLM_NEUTRALITY_FLAGS   1 to inject a directive phrase and a checker flag
//
// No real provider key is read or needed.

export type MockFailureMode = 'http' | 'invalid-json' | 'empty';

export type MockLlmOptions = {
  port?: number;
  hostname?: string;
  latencyMs?: number;
  failureRate?: number;
  failureMode?: MockFailureMode;
  neutralityFlags?: boolean;
};

export type MockLlmServer = {
  url: string;
  port: number;
  stop: () => Promise<void>;
};

export type MockReply = {content: string; inputTokens: number; outputTokens: number};

const DEFAULT_PORT = 4319;

function numberFromEnv(name: string, fallback: number) {
  const raw = Bun.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function flagFromEnv(name: string) {
  const raw = Bun.env[name]?.trim().toLowerCase();
  return Boolean(raw && ['1', 'true', 'yes', 'on'].includes(raw));
}

function failureModeFromEnv(): MockFailureMode {
  const raw = Bun.env.MOCK_LLM_FAIL_MODE?.trim().toLowerCase();
  return raw === 'invalid-json' || raw === 'empty' ? raw : 'http';
}

function tokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

function clampRate(value: number) {
  return Math.min(1, Math.max(0, value));
}

type Fragment = {page: number; section: string | null; text: string};

function firstSentence(text: string, max = 400) {
  const clean = text.replace(/\s+/g, ' ').trim();
  // A citation must end on a word boundary; cutting "repartiției" to "reparti"
  // would make verifyCitations reject it as a truncated quote.
  const trimWord = (value: string) => value.replace(/\s+\S*$/, '').trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g)?.map(sentence => sentence.trim()).filter(Boolean) ?? [];
  const pick = sentences.find(sentence => sentence.length >= 10 && sentence.length <= max);
  if (pick) return pick;
  const short = sentences.find(sentence => sentence.length >= 10);
  if (short) {
    const cut = trimWord(short.slice(0, max));
    if (cut.length >= 10) return cut;
  }
  // Last resort: a word-boundary slice, so a citation never ends mid-word.
  const slice = trimWord(clean.slice(0, max));
  return slice.length >= 10 ? slice : clean;
}

// Summary prompts look like:
//   Punct de agendă: <title>
//
//   Fragmente:
//   [Fragment 1] pagina 11, secțiunea 3.5.2
//   <text>
export function parseSummaryPrompt(userPrompt: string): {title: string; fragments: Fragment[]} {
  const title = /^Punct de agendă:\s*(.*)$/m.exec(userPrompt)?.[1]?.trim() ?? 'Punct de agendă';
  const fragments: Fragment[] = [];
  const pattern = /\[Fragment\s+\d+\]\s*pagina\s+(\d+),\s*secțiunea\s+([^\n]*)\n([\s\S]*?)(?=\n\n\[Fragment\s+\d+\]|$)/g;
  for (const match of userPrompt.matchAll(pattern)) {
    const page = Number(match[1]);
    const sectionRaw = match[2]?.trim() ?? '';
    const text = match[3]?.trim() ?? '';
    if (!Number.isInteger(page) || page < 1 || !text) continue;
    fragments.push({page, section: sectionRaw === '—' || sectionRaw === '-' ? null : sectionRaw, text});
  }
  return {title, fragments};
}

export function buildMockSummary(userPrompt: string, neutralityFlags = false): MockReply {
  const {title, fragments} = parseSummaryPrompt(userPrompt);
  const citations = fragments
    .slice(0, 2)
    .map(fragment => ({page: fragment.page, quote: firstSentence(fragment.text)}))
    .filter(citation => citation.quote.length >= 10);
  if (citations.length === 0) {
    throw new Error('mock_summary_without_fragment');
  }

  const subject = (title.length > 0 ? title : 'punctul de agendă').slice(0, 180);
  const summary = {
    one_line: `Documentul descrie regulile aplicabile pentru ${subject}.`,
    explanation:
      'Documentul prezintă regulile aplicabile punctului de agendă. ' +
      'Textul descrie ce prevede politica și ce date sunt luate în calcul. ' +
      'Fragmentele citate arată formularea din document, fără interpretări suplimentare.',
    impact_performer: 'Pentru artistul interpret, textul descrie cum se aplică regulile documentului la repartiție.',
    impact_songwriter: 'Pentru autor și compozitor, textul descrie regulile care privesc drepturile conexe.',
    impact_producer:
      'Pentru producător, textul descrie datele și documentele folosite în procesul de repartiție.'
      + (neutralityFlags ? ' Ar trebui să votezi pentru această propunere.' : ''),
    citations,
  };
  const content = JSON.stringify(summary);
  return {content, inputTokens: tokens(userPrompt), outputTokens: tokens(content)};
}

// Ask prompts carry their context as:
//   [Sursa 1] <title>, pagina 11, secțiunea 3.5.2
//   <text>
export function buildMockAnswer(userPrompt: string): MockReply {
  const fragments: Fragment[] = [];
  const pattern = /\[Sursa\s+\d+\][^\n]*pagina\s+(\d+),[^\n]*\n([\s\S]*?)(?=\n\n\[Sursa\s+\d+\]|$)/g;
  for (const match of userPrompt.matchAll(pattern)) {
    const page = Number(match[1]);
    const text = match[2]?.trim() ?? '';
    if (!Number.isInteger(page) || page < 1 || !text) continue;
    fragments.push({page, section: null, text});
  }
  const citations = fragments
    .slice(0, 2)
    .map(fragment => ({page: fragment.page, quote: firstSentence(fragment.text)}))
    .filter(citation => citation.quote.length >= 10);
  const content = JSON.stringify({
    answer: citations.length > 0
      ? 'Documentele furnizate descriu prevederile din fragmentele de mai sus.'
      : '',
    citations,
  });
  return {content, inputTokens: tokens(userPrompt), outputTokens: tokens(content)};
}

export function buildMockNeutralityFlag(fields: Record<string, unknown>, enabled: boolean): MockReply {
  const field = Object.keys(fields)[0] ?? 'explanation';
  const flags = enabled
    ? [{field, text: 'Ar trebui să votezi', reason: 'îndeamnă la o alegere de vot'}]
    : [];
  const content = JSON.stringify({flags});
  return {content, inputTokens: tokens(JSON.stringify(fields)), outputTokens: tokens(content)};
}

function replyFor(messages: Array<{role?: string; content?: string}>, neutralityFlags: boolean): MockReply {
  const system = messages.find(message => message.role === 'system')?.content ?? '';
  const user = messages.filter(message => message.role === 'user').at(-1)?.content ?? '';
  const folded = system.toLowerCase();

  if (folded.includes('verificator de neutralitate') || folded.includes('verifică neutralitatea')) {
    let fields: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(user) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) fields = parsed as Record<string, unknown>;
    } catch {
      fields = {};
    }
    return buildMockNeutralityFlag(fields, neutralityFlags);
  }
  if (user.includes('Punct de agendă:')) return buildMockSummary(user, neutralityFlags);
  if (user.includes('Întrebare:')) return buildMockAnswer(user);
  throw new Error('mock_unknown_prompt');
}

function completion(model: string, reply: MockReply) {
  return {
    id: `chatcmpl-mock-${crypto.randomUUID()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{
      index: 0,
      message: {role: 'assistant', content: reply.content},
      finish_reason: 'stop',
    }],
    usage: {
      prompt_tokens: reply.inputTokens,
      completion_tokens: reply.outputTokens,
      total_tokens: reply.inputTokens + reply.outputTokens,
    },
  };
}

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
}

export async function startMockLlmServer(options: MockLlmOptions = {}): Promise<MockLlmServer> {
  const latencyMs = options.latencyMs ?? numberFromEnv('MOCK_LLM_LATENCY_MS', 0);
  const failureRate = clampRate(options.failureRate ?? numberFromEnv('MOCK_LLM_FAILURE_RATE', 0));
  const failureMode = options.failureMode ?? failureModeFromEnv();
  const neutralityFlags = options.neutralityFlags ?? flagFromEnv('MOCK_LLM_NEUTRALITY_FLAGS');
  let requests = 0;

  const server = Bun.serve({
    port: options.port ?? DEFAULT_PORT,
    hostname: options.hostname ?? '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
        return json({
          status: 'ok',
          mock: true,
          realProvider: false,
          server: 'mock-llm',
          requests,
          modes: {latencyMs, failureRate, failureMode, neutralityFlags},
        });
      }
      if (request.method === 'GET' && url.pathname === '/v1/models') {
        return json({
          object: 'list',
          data: [
            {id: 'mock', object: 'model', owned_by: 'local-mock'},
            {id: 'mock-check', object: 'model', owned_by: 'local-mock'},
          ],
        });
      }
      if (request.method !== 'POST' || !['/v1/chat/completions', '/chat/completions'].includes(url.pathname)) {
        return json({error: {message: 'not found', type: 'invalid_request_error'}}, 404);
      }

      requests += 1;
      if (latencyMs > 0) await Bun.sleep(latencyMs);

      let body: {model?: unknown; messages?: unknown};
      try {
        body = await request.json() as {model?: unknown; messages?: unknown};
      } catch {
        return json({error: {message: 'invalid JSON body', type: 'invalid_request_error'}}, 400);
      }
      const messages = Array.isArray(body.messages) ? body.messages as Array<{role?: string; content?: string}> : [];
      const model = typeof body.model === 'string' && body.model.trim() ? body.model : 'mock';

      if (failureRate > 0 && Math.random() < failureRate) {
        if (failureMode === 'http') {
          return json({error: {message: 'mock failure', type: 'server_error'}}, 500);
        }
        const content = failureMode === 'empty' ? '' : 'not json';
        return json(completion(model, {content, inputTokens: 1, outputTokens: 1}));
      }

      let reply: MockReply;
      try {
        reply = replyFor(messages, neutralityFlags);
      } catch (error) {
        return json({
          error: {message: error instanceof Error ? error.message : 'mock error', type: 'invalid_request_error'},
        }, 400);
      }
      return json(completion(model, reply));
    },
  });

  const port = server.port ?? (options.port ?? DEFAULT_PORT);
  return {
    url: `http://${options.hostname ?? '127.0.0.1'}:${port}/v1/chat/completions`,
    port,
    stop: async () => {
      await server.stop(true);
    },
  };
}

if (import.meta.main) {
  const server = await startMockLlmServer();
  console.log(`Mock LLM (OpenAI-compatible) listening on http://127.0.0.1:${server.port}`);
  console.log(`  POST http://127.0.0.1:${server.port}/v1/chat/completions`);
  console.log('  No real provider is called; answers are canned.');
  console.log('  Ctrl+C to stop.');
}
