import {createHash, randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';

// EDI-43: hard cost controls around every model call.
//
// Prices are read from the environment, never guessed. With no price keys the
// computed cost is 0, so a local demo that never calls a model is unaffected;
// a production deployment must set the provider's real prices before the beta.
//
//   AI_MONTHLY_CAP_USD                 global month-to-date cap (default 5)
//   AI_CAP_SUMMARY_USD                 per-feature caps (summary, check, ask)
//   AI_CAP_CHECK_USD
//   AI_CAP_ASK_USD
//   AI_KILL_SWITCH                     1/true/yes/on disables every model call
//   AI_PRICE_INPUT_PER_MTOK            summary/ask model prices, USD per 1M tokens
//   AI_PRICE_OUTPUT_PER_MTOK
//   AI_CHECK_PRICE_INPUT_PER_MTOK      cheaper checker prices (fall back to above)
//   AI_CHECK_PRICE_OUTPUT_PER_MTOK
//   AI_MEMBER_REQUESTS_PER_HOUR        per-member model-call limit (default 30)
//   AI_COST_SALT                       salt for the hashed member reference

export type AiFeature = 'summary' | 'check' | 'ask';

export const aiFeatures: AiFeature[] = ['summary', 'check', 'ask'];

export type BudgetCode =
  | 'kill_switch'
  | 'monthly_cap'
  | 'feature_cap'
  | 'member_rate_limit';

export type AiBudgetDecision = {
  available: boolean;
  code?: BudgetCode;
  reason?: string;
  monthToDateUsd: number;
  monthlyCapUsd: number;
  featureToDateUsd: number;
  featureCapUsd: number | null;
  remainingUsd: number;
};

type Numeric = number | string | null | undefined;

function envNumber(name: string, fallback: number): number {
  const raw = Bun.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function envFlag(name: string): boolean {
  const raw = Bun.env[name]?.trim().toLowerCase();
  return Boolean(raw && ['1', 'true', 'yes', 'on'].includes(raw));
}

export function aiKillSwitchEnabled(): boolean {
  return envFlag('AI_KILL_SWITCH');
}

export function aiMonthlyCapUsd(): number {
  return envNumber('AI_MONTHLY_CAP_USD', 5);
}

export function aiFeatureCapUsd(feature: AiFeature): number {
  switch (feature) {
    case 'summary':
      return envNumber('AI_CAP_SUMMARY_USD', 3);
    case 'check':
      return envNumber('AI_CAP_CHECK_USD', 1);
    case 'ask':
      return envNumber('AI_CAP_ASK_USD', 2);
  }
}

export function aiMemberRequestLimit(): number {
  return Math.floor(envNumber('AI_MEMBER_REQUESTS_PER_HOUR', 30));
}

export type AiPrices = {
  inputPerMTok: number;
  outputPerMTok: number;
  checkInputPerMTok: number;
  checkOutputPerMTok: number;
};

export function aiPrices(): AiPrices {
  const input = envNumber('AI_PRICE_INPUT_PER_MTOK', 0);
  const output = envNumber('AI_PRICE_OUTPUT_PER_MTOK', 0);
  return {
    inputPerMTok: input,
    outputPerMTok: output,
    checkInputPerMTok: envNumber('AI_CHECK_PRICE_INPUT_PER_MTOK', input),
    checkOutputPerMTok: envNumber('AI_CHECK_PRICE_OUTPUT_PER_MTOK', output),
  };
}

export function estimateAiCost(
  feature: AiFeature,
  inputTokens: number,
  outputTokens: number,
  prices: AiPrices = aiPrices(),
): number {
  const inputPrice = feature === 'check' ? prices.checkInputPerMTok : prices.inputPerMTok;
  const outputPrice = feature === 'check' ? prices.checkOutputPerMTok : prices.outputPerMTok;
  const cost = (Math.max(0, inputTokens) / 1_000_000) * inputPrice
    + (Math.max(0, outputTokens) / 1_000_000) * outputPrice;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

// Member ids are personal data; the usage table has no need for them. A salt
// makes the reference stable for rate limiting but not reversible.
export function memberAiRef(memberId: string): string {
  const salt = Bun.env.AI_COST_SALT?.trim() || 'quorum-ai-cost';
  return `m_${createHash('sha256').update(`${salt}:${memberId}`).digest('hex').slice(0, 24)}`;
}

function usd(value: Numeric): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const aiUnavailableMessage =
  'Asistentul AI este temporar indisponibil din cauza limitelor de cost. Îți arătăm conținutul deja pregătit; încearcă din nou mai târziu.';

// Must be called before every model request. Kill switch first, then the
// monthly cap, the per-feature cap and the member's hourly limit. Any database
// failure is treated as "unavailable" so a broken counter cannot spend money.
export async function checkAiBudget(
  options: {feature: AiFeature; memberId?: string; db?: Database},
): Promise<AiBudgetDecision> {
  const monthlyCap = aiMonthlyCapUsd();
  const featureCap = aiFeatureCapUsd(options.feature);
  if (aiKillSwitchEnabled()) {
    return {
      available: false,
      code: 'kill_switch',
      reason: 'Asistentul AI este oprit temporar de operator. Îți arătăm conținutul deja pregătit; încearcă din nou mai târziu.',
      monthToDateUsd: 0,
      monthlyCapUsd: monthlyCap,
      featureToDateUsd: 0,
      featureCapUsd: featureCap,
      remainingUsd: monthlyCap,
    };
  }

  try {
    const db = options.db ?? await getDatabase();
    const totals = await db.query<{month_total: Numeric; feature_total: Numeric}>(`
      SELECT
        COALESCE(sum(cost_usd), 0) AS month_total,
        COALESCE(sum(cost_usd) FILTER (WHERE feature = $1), 0) AS feature_total
      FROM ai_usage
      WHERE at >= date_trunc('month', now())
    `, [options.feature]);
    const monthToDateUsd = usd(totals[0]?.month_total);
    const featureToDateUsd = usd(totals[0]?.feature_total);
    const remainingUsd = Math.max(0, monthlyCap - monthToDateUsd);

    if (monthToDateUsd >= monthlyCap) {
      return {
        available: false,
        code: 'monthly_cap',
        reason: aiUnavailableMessage,
        monthToDateUsd,
        monthlyCapUsd: monthlyCap,
        featureToDateUsd,
        featureCapUsd: featureCap,
        remainingUsd,
      };
    }
    if (featureToDateUsd >= featureCap) {
      return {
        available: false,
        code: 'feature_cap',
        reason: aiUnavailableMessage,
        monthToDateUsd,
        monthlyCapUsd: monthlyCap,
        featureToDateUsd,
        featureCapUsd: featureCap,
        remainingUsd,
      };
    }

    const limit = aiMemberRequestLimit();
    if (options.memberId && limit > 0) {
      const recent = await db.query<{total: number}>(`
        SELECT count(*)::int AS total FROM ai_usage
        WHERE member_id = $1 AND at > now() - interval '1 hour'
      `, [memberAiRef(options.memberId)]);
      if ((recent[0]?.total ?? 0) >= limit) {
        return {
          available: false,
          code: 'member_rate_limit',
          reason: 'Ai atins limita de întrebări cu AI pentru această oră. Încearcă din nou mai târziu.',
          monthToDateUsd,
          monthlyCapUsd: monthlyCap,
          featureToDateUsd,
          featureCapUsd: featureCap,
          remainingUsd,
        };
      }
    }

    return {
      available: true,
      monthToDateUsd,
      monthlyCapUsd: monthlyCap,
      featureToDateUsd,
      featureCapUsd: featureCap,
      remainingUsd,
    };
  } catch (error) {
    console.warn('AI budget check failed; treating AI as unavailable', error);
    return {
      available: false,
      code: 'monthly_cap',
      reason: aiUnavailableMessage,
      monthToDateUsd: 0,
      monthlyCapUsd: monthlyCap,
      featureToDateUsd: 0,
      featureCapUsd: featureCap,
      remainingUsd: 0,
    };
  }
}

export type AiUsageInput = {
  feature: AiFeature;
  model: string;
  inputTokens: number;
  outputTokens: number;
  memberId?: string;
  db?: Database;
};

// Records token counts and the derived cost. Never pass prompt or answer text:
// this function has no field for it and the table has no column for it.
export async function recordAiUsage(input: AiUsageInput): Promise<{costUsd: number}> {
  const costUsd = estimateAiCost(input.feature, input.inputTokens, input.outputTokens);
  try {
    const db = input.db ?? await getDatabase();
    await db.query(`
      INSERT INTO ai_usage (id, feature, model, input_tokens, output_tokens, cost_usd, member_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [
      `ai_${randomUUID()}`,
      input.feature,
      input.model.slice(0, 120),
      Math.max(0, Math.round(input.inputTokens)),
      Math.max(0, Math.round(input.outputTokens)),
      costUsd,
      input.memberId ? memberAiRef(input.memberId) : null,
    ]);
  } catch (error) {
    // A failed usage write must not break the member's answer, but it is logged
    // so operators can see that the counters missed a call.
    console.warn('AI usage write failed', error);
  }
  return {costUsd};
}

export type AiUsageReport = {
  month: string;
  asOf: string;
  killSwitch: boolean;
  monthToDateUsd: number;
  monthlyCapUsd: number;
  remainingUsd: number;
  features: Record<AiFeature, {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    capUsd: number;
    remainingUsd: number;
  }>;
};

export async function getAiUsageReport(db?: Database): Promise<AiUsageReport> {
  const client = db ?? await getDatabase();
  const rows = await client.query<{
    feature: AiFeature;
    requests: number;
    input_tokens: Numeric;
    output_tokens: Numeric;
    cost_usd: Numeric;
  }>(`
    SELECT feature, count(*)::int AS requests,
           COALESCE(sum(input_tokens), 0) AS input_tokens,
           COALESCE(sum(output_tokens), 0) AS output_tokens,
           COALESCE(sum(cost_usd), 0) AS cost_usd
    FROM ai_usage
    WHERE at >= date_trunc('month', now())
    GROUP BY feature
  `);

  const monthlyCap = aiMonthlyCapUsd();
  const features = {} as AiUsageReport['features'];
  let monthToDateUsd = 0;
  for (const feature of aiFeatures) {
    const row = rows.find(entry => entry.feature === feature);
    const costUsd = usd(row?.cost_usd);
    const capUsd = aiFeatureCapUsd(feature);
    monthToDateUsd += costUsd;
    features[feature] = {
      requests: Number(row?.requests ?? 0),
      inputTokens: usd(row?.input_tokens),
      outputTokens: usd(row?.output_tokens),
      costUsd,
      capUsd,
      remainingUsd: Math.max(0, capUsd - costUsd),
    };
  }

  return {
    month: new Date().toISOString().slice(0, 7),
    asOf: new Date().toISOString(),
    killSwitch: aiKillSwitchEnabled(),
    monthToDateUsd,
    monthlyCapUsd: monthlyCap,
    remainingUsd: Math.max(0, monthlyCap - monthToDateUsd),
    features,
  };
}
