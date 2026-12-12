import {checkAiBudget, recordAiUsage} from './ai-cost';
import {logAudit} from './audit';
import {demoSummaryFor, isDemoMode} from './demo-mode';
import type {Database} from './db';
import {
  buildReport,
  checkNeutrality,
  describeCitationFailure,
  findRecommendation,
  fold,
  normalizeQuote,
  verifyCitations,
  type CheckReport,
  type NeutralityModelCall,
  type SourceChunk,
  type SummaryFields,
} from './summary-checks';

// Generates a DRAFT plain-Romanian summary for one agenda item from retrieved
// document chunks. It never publishes: the result is stored as `needs_review`
// together with its check report, and an admin approves it on /admin/review.
// Approved summaries are never touched. With no model configured, nothing
// changes and the committed, reviewed seed summaries keep serving the demo.
//
//   LLM_API_URL        OpenAI-compatible chat completions endpoint
//   LLM_API_KEY        bearer key
//   LLM_MODEL          defaults to muse-ember-1.1-free
//   LLM_CHECK_MODEL    cheaper model for the neutrality check (or NEUTRALITY_MODEL)
//
// The neutrality check has a 10s timeout and any failure falls back to the
// offline Romanian phrase list, so drafts still generate without a key.

const ATTEMPTS = 2;
const TIMEOUT_MS = 20_000;
const CHECK_TIMEOUT_MS = 10_000;
const TOP_CHUNKS = 6;

export {findRecommendation, type SourceChunk};

export type SummaryCitation = {page: number; quote: string};

export type GeneratedSummary = {
  oneLine: string;
  explanation: string;
  impactPerformer: string;
  impactSongwriter: string;
  impactProducer: string;
  citations: SummaryCitation[];
};

export type GenerateResult =
  | {status: 'generated'; itemId: string; summary: GeneratedSummary; report: CheckReport; source: 'model'}
  | {status: 'cached'; itemId: string; summary: GeneratedSummary; source: 'pre-generated'; reason: string}
  | {status: 'skipped_approved'; itemId: string}
  | {status: 'fallback'; itemId: string; reason: string}
  | {status: 'failed'; itemId: string; reason: string};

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

export function summaryFields(summary: GeneratedSummary): SummaryFields {
  return {
    one_line: summary.oneLine,
    explanation: summary.explanation,
    impact_performer: summary.impactPerformer,
    impact_songwriter: summary.impactSongwriter,
    impact_producer: summary.impactProducer,
  };
}

// Structure only: field types, lengths, sentence count, and that each citation
// has a page and a quote. Whether the quote is real is the verifier's job.
export function parseSummaryShape(
  raw: unknown,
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

  const citations: SummaryCitation[] = [];
  if (!Array.isArray(data.citations) || data.citations.length === 0) {
    errors.push('citations trebuie să conțină cel puțin un citat');
  } else {
    data.citations.forEach((entry, index) => {
      const {page, quote} = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
      if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
        errors.push(`citations[${index}].page lipsește sau nu este un număr de pagină`);
      } else if (typeof quote !== 'string' || quote.trim() === '') {
        errors.push(`citations[${index}].quote lipsește`);
      } else {
        citations.push({page, quote: quote.trim()});
      }
    });
  }

  if (errors.length > 0) return {ok: false, errors};
  return {
    ok: true,
    summary: {oneLine, explanation, impactPerformer, impactSongwriter, impactProducer, citations},
  };
}

// Offline check: shape + verbatim citations + banned phrases. Used by tests and
// as the hard gate; the stored report also carries the optional model check.
export function validateSummary(
  raw: unknown,
  chunks: SourceChunk[],
): {ok: true; summary: GeneratedSummary} | {ok: false; errors: string[]} {
  const shape = parseSummaryShape(raw);
  if (!shape.ok) return shape;
  const errors: string[] = [];
  for (const check of verifyCitations(shape.summary.citations, chunks)) {
    if (!check.ok) errors.push(`citatul de pe pagina ${check.page}: ${describeCitationFailure(check)}`);
  }
  for (const [field, text] of Object.entries(summaryFields(shape.summary))) {
    const hit = findRecommendation(text);
    if (hit) errors.push(`${field} conține o recomandare de vot ("${hit}"); folosește formulări descriptive`);
  }
  return errors.length > 0 ? {ok: false, errors} : shape;
}

function tokens(text: string) {
  return fold(normalizeQuote(text))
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

type ChatResult = {
  raw: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
};

// Adapter: one place that knows the wire format, timeout and JSON parsing.
export async function callChat(messages: ChatMessage[], model?: string, timeoutMs = TIMEOUT_MS,
  responseFormat: Record<string, unknown> = {type: 'json_object'}): Promise<ChatResult> {
  if (isDemoMode()) throw new Error('demo_mode');
  const url = Bun.env.LLM_API_URL?.trim();
  const key = Bun.env.LLM_API_KEY?.trim();
  if (!url || !key) throw new Error('model_not_configured');

  const modelName = model || Bun.env.LLM_MODEL?.trim() || 'muse-ember-1.1-free';
  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
    body: JSON.stringify({
      model: modelName,
      temperature: 0.1,
      response_format: responseFormat,
      messages,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`model_http_${response.status}`);
  const data = await response.json() as {
    choices?: Array<{message?: {content?: string}}>;
    usage?: {prompt_tokens?: number; completion_tokens?: number};
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('model_empty');
  return {
    raw: JSON.parse(content),
    model: modelName,
    inputTokens: Number(data.usage?.prompt_tokens ?? 0),
    outputTokens: Number(data.usage?.completion_tokens ?? 0),
  };
}

export function isModelConfigured() {
  return Boolean(Bun.env.LLM_API_URL?.trim() && Bun.env.LLM_API_KEY?.trim());
}

const neutralityPrompt =
  'Ești un verificator de neutralitate. Primești câmpuri dintr-un rezumat despre un document al unei societăți de gestiune. ' +
  'Marchează orice formulare care recomandă cum să voteze cineva, îndeamnă la o alegere, sau exprimă o judecată ' +
  '(bun/rău, corect/greșit, avantajos/dezavantajos) în loc să descrie ce spune documentul. ' +
  'Descrierile neutre ("politica prevede…") NU se marchează. ' +
  'Returnează JSON strict: {"flags": [{"field": string, "text": string, "reason": string}]}; flags gol dacă totul e neutru.';

// Second, cheaper model pass. Returns undefined when no model is configured so
// the caller falls back to the phrase list alone.
export function neutralityModelCall(): NeutralityModelCall | undefined {
  if (!isModelConfigured()) return undefined;
  return async fields => {
    const budget = await checkAiBudget({feature: 'check'});
    if (!budget.available) throw new Error(budget.reason ?? 'ai_unavailable');
    const result = await callChat(
      [
        {role: 'system', content: neutralityPrompt},
        {role: 'user', content: JSON.stringify(fields)},
      ],
      Bun.env.NEUTRALITY_MODEL?.trim() || Bun.env.LLM_CHECK_MODEL?.trim() || undefined,
      CHECK_TIMEOUT_MS,
    );
    await recordAiUsage({
      feature: 'check',
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    });
    return result.raw;
  };
}

export async function runChecks(
  summary: GeneratedSummary,
  chunks: SourceChunk[],
  modelCall?: NeutralityModelCall,
): Promise<CheckReport> {
  const citations = verifyCitations(summary.citations, chunks);
  const neutrality = await checkNeutrality(summaryFields(summary), modelCall);
  return buildReport(citations, neutrality);
}

function failureFeedback(report: CheckReport) {
  const problems = [
    ...report.citations.filter(check => !check.ok).map(check => `citatul de pe pagina ${check.page}: ${describeCitationFailure(check)}`),
    ...report.neutrality.flags.map(flag => `${flag.field}: "${flag.text}" (${flag.reason})`),
  ];
  return problems.join('; ');
}

// Up to ATTEMPTS tries. After a rejected answer the failures are sent back so
// the model can correct itself once. If the last attempt still fails the
// checks, the draft is returned with its failing report so an admin can see
// what went wrong (it stays needs_review and cannot be approved as is).
export async function generateSummary(
  title: string,
  chunks: SourceChunk[],
  modelCall: NeutralityModelCall | undefined = neutralityModelCall(),
): Promise<{ok: true; summary: GeneratedSummary; report: CheckReport} | {ok: false; reason: string}> {
  // Demo safety net: even a direct caller can never reach the network.
  if (isDemoMode()) {
    return {ok: false, reason: 'Mod demo: generarea cu AI este dezactivată; se folosește conținutul pre-generat.'};
  }
  const messages: ChatMessage[] = [
    {role: 'system', content: systemPrompt},
    {role: 'user', content: userPrompt(title, chunks)},
  ];
  let reason = 'necunoscut';
  let lastDraft: {summary: GeneratedSummary; report: CheckReport} | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      // Checked before every attempt: a retry costs money too.
      const budget = await checkAiBudget({feature: 'summary'});
      if (!budget.available) return {ok: false, reason: budget.reason ?? 'Asistentul AI este temporar indisponibil.'};
      const completion = await callChat(messages);
      await recordAiUsage({
        feature: 'summary',
        model: completion.model,
        inputTokens: completion.inputTokens,
        outputTokens: completion.outputTokens,
      });
      const raw = completion.raw;
      const shape = parseSummaryShape(raw);
      if (!shape.ok) {
        reason = shape.errors.join('; ');
        messages.push(
          {role: 'assistant', content: JSON.stringify(raw)},
          {role: 'user', content: `Răspunsul nu este valid: ${reason}. Corectează și returnează din nou doar JSON.`},
        );
        continue;
      }
      const report = await runChecks(shape.summary, chunks, modelCall);
      if (report.passed) return {ok: true, summary: shape.summary, report};
      lastDraft = {summary: shape.summary, report};
      reason = failureFeedback(report);
      messages.push(
        {role: 'assistant', content: JSON.stringify(raw)},
        {role: 'user', content: `Verificările au eșuat: ${reason}. Corectează și returnează din nou doar JSON.`},
      );
    } catch (cause) {
      reason = cause instanceof Error ? cause.message : 'eroare model';
      if (reason === 'model_not_configured') break;
    }
  }
  if (lastDraft) return {ok: true, ...lastDraft};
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
  const budget = await checkAiBudget({feature: 'summary'});
  if (!budget.available) {
    return {
      status: 'fallback',
      itemId,
      reason: `${budget.reason ?? 'Asistentul AI este temporar indisponibil.'} Rămân rezumatele revizuite existente.`,
    };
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
    await logAudit({
      actor: actorEmail,
      action: 'summary.generate_failed',
      objectType: 'agenda_item',
      objectId: itemId,
      detail: {reason: result.reason},
    });
    return {status: 'failed', itemId, reason: result.reason};
  }

  const {summary, report} = result;
  // Re-check status in the UPDATE itself so a concurrent approval is never overwritten.
  const updated = await db.query<{id: string}>(`
    UPDATE agenda_item
    SET summary_short = $2, summary_long = $3, impact_performer = $4, impact_songwriter = $5,
        impact_producer = $6, citations = $7::jsonb, checks = $8::jsonb, status = 'needs_review'
    WHERE id = $1 AND status <> 'approved'
    RETURNING id
  `, [
    itemId, summary.oneLine, summary.explanation, summary.impactPerformer, summary.impactSongwriter,
    summary.impactProducer, JSON.stringify(summary.citations), JSON.stringify(report),
  ]);
  if (updated.length === 0) return {status: 'skipped_approved', itemId};

  await logAudit({
    actor: actorEmail,
    action: 'summary.generate',
    objectType: 'agenda_item',
    objectId: itemId,
    before: {status: item.status, summaryShort: item.summary_short},
    after: {status: 'needs_review', summaryShort: summary.oneLine, citations: summary.citations},
    detail: {
      checks: {passed: report.passed, neutrality: report.neutrality.method, failures: failureFeedback(report) || null},
    },
  });
  return {status: 'generated', itemId, summary, report, source: 'model'};
}
