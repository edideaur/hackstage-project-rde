import {randomUUID} from 'node:crypto';
import {checkAiBudget, recordAiUsage} from './ai-cost';
import {
  demoOfflineAnswer,
  demoQuestions,
  isDemoMode,
  matchCachedAnswer,
} from './demo-mode';
import {getDatabase} from './db';
import {getRequestMember} from './member-api';

const noStore = {'Cache-Control': 'no-store'};
const maxQuestionLength = 500;
const questionsPerHour = 20;

export type Chunk = {
  id: string;
  page: number;
  section: string | null;
  text: string;
  title: string;
  source_url: string;
  document_id: string;
};

export type Citation = {
  documentTitle: string;
  page: number;
  quote: string;
  sourceUrl: string;
};

const stopwords = new Set([
  'care', 'pentru', 'este', 'sunt', 'sau', 'din', 'pe', 'cu', 'mai', 'se', 'nu', 'daca',
  'ce', 'cum', 'cat', 'cand', 'unde', 'cine', 'acest', 'aceasta', 'aceste', 'asta', 'lui',
  'un', 'o', 'niste', 'la', 'de', 'si', 'in', 'al', 'ale', 'a', 'ai', 'ale', 'imi', 'pot',
  'poate', 'vreau', 'despre', 'fi', 'fie', 'ca', 'sa', 'se', 'am', 'are', 'au', 'fost',
]);

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function normalise(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokens(value: string) {
  return normalise(value)
    .split(/[^a-z0-9]+/)
    .filter(token => token.length >= 3 && !stopwords.has(token));
}

function scoreText(text: string, queryTokens: string[]) {
  const haystack = normalise(text);
  let score = 0;
  for (const token of queryTokens) {
    const matches = haystack.split(token).length - 1;
    score += matches * Math.min(token.length, 10);
  }
  return score;
}

function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map(sentence => sentence.trim())
    .filter(sentence => sentence.length > 30);
}

function extractAnswer(question: string, chunks: Chunk[]) {
  const queryTokens = tokens(question);
  if (queryTokens.length === 0) return null;

  const ranked = chunks
    .map(chunk => ({
      chunk,
      score: scoreText(`${chunk.title} ${chunk.section ?? ''} ${chunk.text}`, queryTokens),
    }))
    .filter(item => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);

  if (ranked.length === 0) return null;

  const selected: Array<{sentence: string; chunk: Chunk; score: number}> = [];
  for (const item of ranked) {
    for (const sentence of sentences(item.chunk.text)) {
      const score = scoreText(sentence, queryTokens);
      if (score > 0) selected.push({sentence, chunk: item.chunk, score});
    }
  }
  if (selected.length === 0) return null;

  selected.sort((left, right) => right.score - left.score);
  const best = selected.slice(0, 3);
  const citations: Citation[] = [];
  for (const item of best) {
    if (citations.some(citation => citation.page === item.chunk.page && citation.quote === item.sentence)) continue;
    citations.push({
      documentTitle: item.chunk.title,
      page: item.chunk.page,
      quote: item.sentence,
      sourceUrl: `${item.chunk.source_url}#page=${item.chunk.page}`,
    });
    if (citations.length >= 3) break;
  }

  return {
    answer: `Documentele publice spun: ${best.map(item => item.sentence).join(' ')}`,
    citations,
  };
}

class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

async function askModel(question: string, chunks: Chunk[], memberId: string) {
  if (isDemoMode()) return null;
  const url = Bun.env.LLM_API_URL?.trim();
  const key = Bun.env.LLM_API_KEY?.trim();
  if (!url || !key) return null;

  const budget = await checkAiBudget({feature: 'ask', memberId});
  if (!budget.available) throw new AiUnavailableError(budget.reason ?? 'Asistentul AI este temporar indisponibil.');

  const model = Bun.env.LLM_MODEL?.trim() || 'muse-ember-1.1-free';
  const context = chunks.map((chunk, index) => [
    `[Sursa ${index + 1}] ${chunk.title}, pagina ${chunk.page}, secțiunea ${chunk.section ?? '—'}`,
    chunk.text,
  ].join('\n')).join('\n\n');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: {type: 'json_object'},
      messages: [
        {
          role: 'system',
          content:
            'Răspunde în română, doar din fragmentele furnizate. Nu recomanda cum să voteze cineva. ' +
            'Returnează JSON strict: {"answer": string, "citations": [{"page": number, "quote": string}]}. ' +
            'Fiecare citat trebuie să fie copiat cuvânt cu cuvânt din fragmentul de pe pagina indicată. ' +
            'Dacă fragmentele nu răspund, returnează answer gol și citations goale.',
        },
        {role: 'user', content: `Întrebare: ${question}\n\nFragmente:\n${context}`},
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) throw new Error('model');
  const data = await response.json() as {
    choices?: Array<{message?: {content?: string}}>;
    usage?: {prompt_tokens?: number; completion_tokens?: number};
  };
  await recordAiUsage({
    feature: 'ask',
    model,
    inputTokens: Number(data.usage?.prompt_tokens ?? 0),
    outputTokens: Number(data.usage?.completion_tokens ?? 0),
    memberId,
  });
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('model');
  const parsed = JSON.parse(content) as {answer?: unknown; citations?: unknown};
  if (typeof parsed.answer !== 'string' || !parsed.answer.trim()) return null;
  if (!Array.isArray(parsed.citations)) return null;

  const citations: Citation[] = [];
  for (const raw of parsed.citations) {
    if (!raw || typeof raw !== 'object') continue;
    const citation = raw as {page?: unknown; quote?: unknown};
    const page = typeof citation.page === 'number' ? citation.page : Number(citation.page);
    const quote = typeof citation.quote === 'string' ? citation.quote.trim() : '';
    if (!Number.isFinite(page) || quote.length < 10) continue;
    const chunk = chunks.find(item => item.page === page && item.text.includes(quote));
    if (!chunk) continue;
    citations.push({
      documentTitle: chunk.title,
      page,
      quote,
      sourceUrl: `${chunk.source_url}#page=${page}`,
    });
  }

  if (citations.length === 0) return null;
  return {answer: parsed.answer.trim(), citations};
}

export type DemoAskResult = {
  answered: boolean;
  answer: string;
  citations: Citation[];
  suggestions: string[];
  cached: boolean;
  demo: true;
};

// Demo-mode answer: only cached, reviewed content. When the question is not in
// data/demo/qa.json the app says so instead of guessing or calling a model.
// Local chunks are used to confirm a citation and to prefer the live document
// URL; no network request is made.
export function answerFromDemo(question: string, chunks: Chunk[] = []): DemoAskResult {
  const cached = matchCachedAnswer(question);
  if (!cached) {
    return {
      answered: false,
      answer: demoOfflineAnswer,
      citations: [],
      suggestions: demoQuestions.questions.slice(0, 3).map(entry => entry.question),
      cached: false,
      demo: true,
    };
  }

  const citations: Citation[] = cached.citations.map(citation => {
    const local = chunks.find(chunk =>
      chunk.page === citation.page &&
      normalise(chunk.text).includes(normalise(citation.quote)),
    );
    return {
      documentTitle: local?.title ?? citation.documentTitle,
      page: citation.page,
      quote: citation.quote,
      sourceUrl: local ? `${local.source_url}#page=${citation.page}` : citation.sourceUrl,
    };
  });

  return {
    answered: true,
    answer: cached.answer,
    citations,
    suggestions: [],
    cached: true,
    demo: true,
  };
}

async function ask(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Intră în cont ca să poți pune o întrebare.'}, 401);

  let body: {question?: unknown} | null = null;
  try {
    body = await request.json() as {question?: unknown};
  } catch {
    return json({message: 'Cererea nu este validă.'}, 400);
  }

  const question = typeof body?.question === 'string' ? body.question.trim().slice(0, maxQuestionLength) : '';
  if (question.length < 8) return json({message: 'Scrie o întrebare mai clară, de cel puțin 8 caractere.'}, 400);

  const db = await getDatabase();
  const recent = await db.query<{total: number}>(`
    SELECT count(*)::int AS total FROM question_log
    WHERE member_id = $1 AND asked_at > now() - interval '1 hour'
  `, [member.id]);
  if ((recent[0]?.total ?? 0) >= questionsPerHour) {
    return json({message: 'Ai pus deja 20 de întrebări în ultima oră. Încearcă din nou mai târziu.'}, 429);
  }

  const chunks = await db.query<Chunk>(`
    SELECT c.id, c.page, c.section, c.text, d.title, d.source_url, d.id AS document_id
    FROM chunk c JOIN document d ON d.id = c.document_id
    ORDER BY c.page
  `);

  // Demo mode: cached answers only. Chunks come from the local database and
  // are used to confirm citations; the model is never called.
  if (isDemoMode()) {
    const demo = answerFromDemo(question, chunks);
    await db.query(`INSERT INTO question_log (id, member_id) VALUES ($1, $2)`, [
      `q_${randomUUID()}`,
      member.id,
    ]);
    return json(demo);
  }

  let result: {answer: string; citations: Citation[]} | null = null;
  let aiLimited = false;
  let aiNote: string | undefined;
  try {
    result = await askModel(question, chunks, member.id);
  } catch (error) {
    result = null;
    if (error instanceof AiUnavailableError) {
      aiLimited = true;
      aiNote = error.message;
    }
  }
  if (!result) result = extractAnswer(question, chunks);

  const suggestions = result
    ? []
    : (await db.query<{title: string}>(`
        SELECT title FROM agenda_item WHERE status = 'approved' ORDER BY order_index LIMIT 3
      `)).map(row => row.title);

  await db.query(`INSERT INTO question_log (id, member_id) VALUES ($1, $2)`, [
    `q_${randomUUID()}`,
    member.id,
  ]);

  if (!result) {
    return json({
      answered: false,
      answer: aiLimited
        ? `${aiNote ?? 'Asistentul AI este temporar indisponibil.'} Documentele disponibile nu răspund la această întrebare. Poți încerca despre:`
        : 'Documentele disponibile nu răspund la această întrebare. Poți încerca despre:',
      citations: [],
      suggestions,
      aiLimited,
    });
  }

  return json({
    answered: true,
    ...result,
    suggestions: [],
    aiLimited,
    ...(aiLimited ? {note: aiNote} : {}),
  });
}

export const askApiRoutes = {
  '/api/ask': {POST: ask},
};
