import {randomUUID} from 'node:crypto';
import {normalizeForQuote} from './admin-review-api';
import {demoSummaryFor, isDemoMode} from './demo-mode';
import type {Database} from './db';

// Generates a DRAFT plain-Romanian summary for one agenda item from retrieved
// document chunks. It never publishes: the result is stored as `needs_review`
// and an admin approves it on /admin/review. Approved summaries are never
// touched. With no model configured, nothing changes and the committed,
// reviewed seed summaries keep serving the demo.
//
//   LLM_API_URL    OpenAI-compatible chat completions endpoint
//   LLM_API_KEY    bearer key
//   LLM_MODEL      defaults to muse-ember-1.1-free

const ATTEMPTS = 2;
const TIMEOUT_MS = 20_000;
const TOP_CHUNKS = 6;

export type SummaryCitation = {page: number; quote: string};

export type GeneratedSummary = {
  oneLine: string;
  explanation: string;
  impactPerformer: string;
  impactSongwriter: string;
  impactProducer: string;
  citations: SummaryCitation[];
};

export type SourceChunk = {page: number; section: string | null; text: string};

export type GenerateResult =
  | {status: 'generated'; itemId: string; summary: GeneratedSummary; source: 'model'}
  | {status: 'cached'; itemId: string; summary: GeneratedSummary; source: 'pre-generated'; reason: string}
  | {status: 'skipped_approved'; itemId: string}
  | {status: 'fallback'; itemId: string; reason: string}
  | {status: 'failed'; itemId: string; reason: string};

function fold(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
}

// The summary must describe what the policy says, never tell anyone how to
// vote. Patterns run on accent-folded lowercase text (JS `\b` ignores accents).
const recommendationPatterns: RegExp[] = [
  /\b(nu )?ar trebui sa (vot|aprob|sustin|resping|alegi|alegeti|abtin)/,
  /\bar fi bine sa (vot|aprob|sustin|resping|alegi|alegeti)/,
  /\bvot(eaza|ati|ezi|eze)\b/,
  /\b(iti|va|te|v-?) ?(recomand|sugerez|sfatuiesc|indemn)/,
  /\b(recomand|recomandam|sugeram|sfatuim|indemnam)\b/,
  /\bvotul (tau |dumneavoastra )?(ideal|corect|potrivit)/,
];

export function findRecommendation(text: string): string | null {
  const folded = fold(text);
  for (const pattern of recommendationPatterns) {
    const match = pattern.exec(folded);
    if (match) return match[0];
  }
  return null;
}

function countSentences(text: string) {
  return (text.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? []).map(s => s.trim()).filter(Boolean).length;
}

function str(value: unknown, field: string, errors: string[], max: number) {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${field} lipsește sau nu este text`);
    return '';
  }
  if (value.length > max) errors.push(`${field} este prea lung (${value.length} > ${max})`);
  return value.trim();
}

// Strict validation of the model's JSON. Returns the typed summary or every
// problem found, which is fed back to the model on a retry.
export function validateSummary(
  raw: unknown,
  chunks: SourceChunk[],
): {ok: true; summary: GeneratedSummary} | {ok: false; errors: string[]} {
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {ok: false, errors: ['răspunsul nu este un obiect JSON']};
  }
  const data = raw as Record<string, unknown>;

  const oneLine = str(data.one_line, 'one_line', errors, 240);
  const explanation = str(data.explanation, 'explanation', errors, 1500);
  const impactPerformer = str(data.impact_performer, 'impact_performer', errors, 700);
  const impactSongwriter = str(data.impact_songwriter, 'impact_songwriter', errors, 700);
  const impactProducer = str(data.impact_producer, 'impact_producer', errors, 700);

  if (explanation) {
    const sentences = countSentences(explanation);
    if (sentences < 3 || sentences > 5) errors.push(`explanation are ${sentences} propoziții, trebuie 3–5`);
  }

  for (const [field, text] of [
    ['one_line', oneLine],
    ['explanation', explanation],
    ['impact_performer', impactPerformer],
    ['impact_songwriter', impactSongwriter],
    ['impact_producer', impactProducer],
  ] as const) {
    const hit = findRecommendation(text);
    if (hit) errors.push(`${field} conține o recomandare de vot ("${hit}"); folosește formulări descriptive`);
  }

  const citations: SummaryCitation[] = [];
  if (!Array.isArray(data.citations) || data.citations.length === 0) {
    errors.push('citations trebuie să conțină cel puțin un citat');
  } else {
    const byPage = new Map<number, string>();
    for (const chunk of chunks) {
      byPage.set(chunk.page, `${byPage.get(chunk.page) ?? ''} ${chunk.text}`);
    }
    data.citations.forEach((entry, index) => {
      if (typeof entry !== 'object' || entry === null) {
        errors.push(`citations[${index}] nu este un obiect`);
        return;
      }
      const {page, quote} = entry as Record<string, unknown>;
      if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
        errors.push(`citations[${index}].page lipsește sau nu este un număr de pagină`);
        return;
      }
      if (typeof quote !== 'string' || quote.trim().length < 10) {
        errors.push(`citations[${index}].quote lipsește sau este prea scurt`);
        return;
      }
      const pageText = normalizeForQuote(byPage.get(page) ?? '');
      if (!pageText.includes(normalizeForQuote(quote))) {
        errors.push(`citations[${index}] (pagina ${page}) nu apare cuvânt cu cuvânt în fragmentele furnizate`);
        return;
      }
      citations.push({page, quote: quote.trim()});
    });
  }

  if (errors.length > 0) return {ok: false, errors};
  return {
    ok: true,
    summary: {oneLine, explanation, impactPerformer, impactSongwriter, impactProducer, citations},
  };
}

function tokens(text: string) {
  return fold(normalizeForQuote(text))
    .split(/[^a-z0-9]+/)
    .filter(token => token.length > 3)
    // Crude Romanian stemming: compare on a 5-letter prefix so that
    // "producători" matches "producător" and "trimestrială" matches "trimestrial".
    .map(token => token.slice(0, 5));
}

// Keyword-overlap retrieval over the item's source document.
export function retrieveChunks(query: string, chunks: SourceChunk[], limit = TOP_CHUNKS): SourceChunk[] {
  const wanted = new Set(tokens(query));
  return chunks
    .map(chunk => ({chunk, score: new Set(tokens(`${chunk.section ?? ''} ${chunk.text}`).filter(token => wanted.has(token))).size}))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.page - b.chunk.page)
    .slice(0, limit)
    .map(item => item.chunk);
}

type ChatMessage = {role: 'system' | 'user' | 'assistant'; content: string};

const systemPrompt =
  'Ești un editor care explică documente ale societăților de gestiune colectivă pe înțelesul artiștilor, în română simplă. ' +
  'Folosești DOAR fragmentele furnizate. Descrii ce prevede documentul ("politica prevede", "documentul spune"). ' +
  'NU recomanzi cum să voteze cineva, nu spune "ar trebui să votezi", "votează", "îți recomand" și nu îndemni la nimic. ' +
  'Returnează JSON strict, fără text în afară de JSON: ' +
  '{"one_line": string (o propoziție), "explanation": string (3–5 propoziții), ' +
  '"impact_performer": string (ce înseamnă pentru artist interpret), ' +
  '"impact_songwriter": string (ce înseamnă pentru autor/compozitor), ' +
  '"impact_producer": string (ce înseamnă pentru producător), ' +
  '"citations": [{"page": număr, "quote": string}]}. ' +
  'Fiecare citat trebuie copiat cuvânt cu cuvânt, fără modificări, din fragmentul de pe pagina indicată. ' +
  'Dacă fragmentele nu susțin punctul de agendă, citează ce ai și spune clar ce nu reiese din ele.';

function userPrompt(title: string, chunks: SourceChunk[]) {
  const context = chunks
    .map((chunk, index) => `[Fragment ${index + 1}] pagina ${chunk.page}, secțiunea ${chunk.section ?? '—'}\n${chunk.text}`)
    .join('\n\n');
  return `Punct de agendă: ${title}\n\nFragmente:\n${context}`;
}

// Adapter: one place that knows the wire format, timeout and JSON parsing.
async function callModel(messages: ChatMessage[]): Promise<unknown> {
  if (isDemoMode()) throw new Error('demo_mode');
  const url = Bun.env.LLM_API_URL?.trim();
  const key = Bun.env.LLM_API_KEY?.trim();
  if (!url || !key) throw new Error('model_not_configured');

  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
    body: JSON.stringify({
      model: Bun.env.LLM_MODEL?.trim() || 'muse-ember-1.1-free',
      temperature: 0.1,
      response_format: {type: 'json_object'},
      messages,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`model_http_${response.status}`);
  const data = await response.json() as {choices?: Array<{message?: {content?: string}}>};
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('model_empty');
  return JSON.parse(content);
}

export function isModelConfigured() {
  return Boolean(Bun.env.LLM_API_URL?.trim() && Bun.env.LLM_API_KEY?.trim());
}

// Up to ATTEMPTS tries. After a rejected answer the validation errors are sent
// back so the model can correct itself; the last error is reported on failure.
export async function generateSummary(
  title: string,
  chunks: SourceChunk[],
): Promise<{ok: true; summary: GeneratedSummary} | {ok: false; reason: string}> {
  // Demo safety net: even a direct caller can never reach the network.
  if (isDemoMode()) {
    return {ok: false, reason: 'Mod demo: generarea cu AI este dezactivată; se folosește conținutul pre-generat.'};
  }
  const messages: ChatMessage[] = [
    {role: 'system', content: systemPrompt},
    {role: 'user', content: userPrompt(title, chunks)},
  ];
  let reason = 'necunoscut';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const raw = await callModel(messages);
      const checked = validateSummary(raw, chunks);
      if (checked.ok) return checked;
      reason = checked.errors.join('; ');
      messages.push(
        {role: 'assistant', content: JSON.stringify(raw)},
        {role: 'user', content: `Răspunsul nu este valid: ${reason}. Corectează și returnează din nou doar JSON.`},
      );
    } catch (cause) {
      reason = cause instanceof Error ? cause.message : 'eroare model';
      if (reason === 'model_not_configured') break;
    }
  }
  return {ok: false, reason};
}

type ItemRow = {
  id: string;
  title: string;
  status: string;
  source_document_id: string | null;
  summary_short: string;
  summary_long: string;
};

export async function generateDraftForItem(db: Database, itemId: string, actorEmail: string): Promise<GenerateResult> {
  // Offline demo: serve the reviewed, pre-generated row and never query the
  // database or the model. Pipeline is reported as `cached` so the admin UI can
  // explain why nothing was regenerated.
  if (isDemoMode()) {
    const cached = demoSummaryFor(itemId);
    if (!cached) {
      return {
        status: 'fallback',
        itemId,
        reason: 'Mod demo: punctul nu are conținut pre-generat, iar generarea AI este dezactivată.',
      };
    }
    return {
      status: 'cached',
      itemId,
      source: 'pre-generated',
      reason: 'Mod demo: se servește rezumatul pre-generat pentru demonstrație.',
      summary: {
        oneLine: cached.summary_short,
        explanation: cached.summary_long,
        impactPerformer: cached.impact_performer,
        impactSongwriter: cached.impact_songwriter,
        impactProducer: cached.impact_producer,
        citations: cached.citations.map(({page, quote}) => ({page, quote})),
      },
    };
  }

  const rows = await db.query<ItemRow>(
    'SELECT id, title, status, source_document_id, summary_short, summary_long FROM agenda_item WHERE id = $1',
    [itemId],
  );
  const item = rows[0];
  if (!item) return {status: 'failed', itemId, reason: 'Punctul de agendă nu există.'};

  // Re-running must never change a reviewed, published summary.
  if (item.status === 'approved') return {status: 'skipped_approved', itemId};

  if (!isModelConfigured()) {
    return {status: 'fallback', itemId, reason: 'Modelul nu este configurat; rămân rezumatele revizuite din seed.'};
  }
  if (!item.source_document_id) return {status: 'failed', itemId, reason: 'Punctul nu are document sursă.'};

  const all = await db.query<SourceChunk>(
    'SELECT page, section, text FROM chunk WHERE document_id = $1 ORDER BY page, id',
    [item.source_document_id],
  );
  const chunks = retrieveChunks(`${item.title} ${item.summary_short} ${item.summary_long}`, all);
  if (chunks.length === 0) return {status: 'failed', itemId, reason: 'Nu am găsit fragmente relevante în document.'};

  const result = await generateSummary(item.title, chunks);
  if (!result.ok) {
    await db.query(
      `INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
       VALUES ($1, $2, 'summary.generate_failed', 'agenda_item', $3, $4)`,
      [randomUUID(), actorEmail, itemId, JSON.stringify({reason: result.reason})],
    );
    return {status: 'failed', itemId, reason: result.reason};
  }

  const {summary} = result;
  // Re-check status in the UPDATE itself so a concurrent approval is never overwritten.
  const updated = await db.query<{id: string}>(`
    UPDATE agenda_item
    SET summary_short = $2, summary_long = $3, impact_performer = $4, impact_songwriter = $5,
        impact_producer = $6, citations = $7::jsonb, status = 'needs_review'
    WHERE id = $1 AND status <> 'approved'
    RETURNING id
  `, [
    itemId, summary.oneLine, summary.explanation, summary.impactPerformer, summary.impactSongwriter,
    summary.impactProducer, JSON.stringify(summary.citations),
  ]);
  if (updated.length === 0) return {status: 'skipped_approved', itemId};

  await db.query(
    `INSERT INTO audit_log (id, actor, action, object_type, object_id, detail)
     VALUES ($1, $2, 'summary.generate', 'agenda_item', $3, $4)`,
    [
      randomUUID(), actorEmail, itemId,
      JSON.stringify({
        before: {status: item.status, summaryShort: item.summary_short},
        after: {status: 'needs_review', summaryShort: summary.oneLine, citations: summary.citations},
      }),
    ],
  );
  return {status: 'generated', itemId, summary, source: 'model'};
}
