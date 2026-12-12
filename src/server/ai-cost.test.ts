import {afterAll, afterEach, beforeAll, describe, expect, test} from 'bun:test';
import type {Database} from './db';
import {
  aiKillSwitchEnabled,
  checkAiBudget,
  getAiUsageReport,
  memberAiRef,
  recordAiUsage,
} from './ai-cost';
import {createTestDatabase} from './test-db';

let db: Database;

const envKeys = [
  'AI_KILL_SWITCH',
  'AI_MONTHLY_CAP_USD',
  'AI_CAP_SUMMARY_USD',
  'AI_CAP_CHECK_USD',
  'AI_CAP_ASK_USD',
  'AI_PRICE_INPUT_PER_MTOK',
  'AI_PRICE_OUTPUT_PER_MTOK',
  'AI_CHECK_PRICE_INPUT_PER_MTOK',
  'AI_CHECK_PRICE_OUTPUT_PER_MTOK',
  'AI_MEMBER_REQUESTS_PER_HOUR',
  'AI_COST_SALT',
];
const saved = new Map<string, string | undefined>();

beforeAll(async () => {
  db = await createTestDatabase();
});

afterAll(async () => {
  await db.close();
});

afterEach(async () => {
  for (const key of envKeys) {
    const previous = saved.get(key);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    saved.delete(key);
  }
  await db.exec('DELETE FROM ai_usage');
});

function setEnv(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    process.env[key] = value;
  }
}

async function spend(costUsd: number, feature = 'summary') {
  await db.query(`
    INSERT INTO ai_usage (id, feature, model, input_tokens, output_tokens, cost_usd)
    VALUES ($1, $2, 'test-model', 10, 10, $3)
  `, [`ai_${Math.random()}`, feature, costUsd]);
}

describe('AI budget gate', () => {
  test('the kill switch blocks every feature before touching the budget', async () => {
    setEnv({AI_KILL_SWITCH: '1'});
    expect(aiKillSwitchEnabled()).toBe(true);
    for (const feature of ['summary', 'check', 'ask'] as const) {
      const decision = await checkAiBudget({feature, db});
      expect(decision.available).toBe(false);
      expect(decision.code).toBe('kill_switch');
      expect(decision.reason).toContain('temporar');
    }
  });

  test('the monthly cap blocks a call and reports the remaining budget', async () => {
    setEnv({AI_MONTHLY_CAP_USD: '0.05', AI_CAP_SUMMARY_USD: '10'});
    await spend(0.06);
    const decision = await checkAiBudget({feature: 'summary', db});
    expect(decision.available).toBe(false);
    expect(decision.code).toBe('monthly_cap');
    expect(decision.monthToDateUsd).toBeGreaterThanOrEqual(0.06);
    expect(decision.remainingUsd).toBe(0);
  });

  test('a per-feature cap blocks only that feature', async () => {
    setEnv({AI_MONTHLY_CAP_USD: '10', AI_CAP_SUMMARY_USD: '0.01', AI_CAP_ASK_USD: '5'});
    await spend(0.02, 'summary');
    expect((await checkAiBudget({feature: 'summary', db})).code).toBe('feature_cap');
    expect((await checkAiBudget({feature: 'ask', db})).available).toBe(true);
  });

  test('the per-member hourly limit blocks after the configured number of calls', async () => {
    setEnv({AI_MONTHLY_CAP_USD: '10', AI_CAP_ASK_USD: '10', AI_MEMBER_REQUESTS_PER_HOUR: '2'});
    await recordAiUsage({feature: 'ask', model: 'test', inputTokens: 1, outputTokens: 1, memberId: 'mem_rate', db});
    await recordAiUsage({feature: 'ask', model: 'test', inputTokens: 1, outputTokens: 1, memberId: 'mem_rate', db});
    const blocked = await checkAiBudget({feature: 'ask', memberId: 'mem_rate', db});
    expect(blocked.available).toBe(false);
    expect(blocked.code).toBe('member_rate_limit');
    // Another member still has their own budget.
    expect((await checkAiBudget({feature: 'ask', memberId: 'mem_other', db})).available).toBe(true);
  });
});

describe('AI usage accounting', () => {
  test('records tokens and a price-derived cost without any prompt text', async () => {
    setEnv({
      AI_PRICE_INPUT_PER_MTOK: '2',
      AI_PRICE_OUTPUT_PER_MTOK: '4',
      AI_CHECK_PRICE_INPUT_PER_MTOK: '0.5',
      AI_CHECK_PRICE_OUTPUT_PER_MTOK: '1',
    });
    const result = await recordAiUsage({
      feature: 'ask',
      model: 'muse-ember-test',
      inputTokens: 1000,
      outputTokens: 500,
      memberId: 'mem_secret_123',
      db,
    });
    expect(result.costUsd).toBeCloseTo(0.004, 6);

    const rows = await db.query<Record<string, unknown>>('SELECT * FROM ai_usage');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.model).toBe('muse-ember-test');
    expect(rows[0]?.input_tokens).toBe(1000);
    expect(rows[0]?.output_tokens).toBe(500);
    expect(rows[0]?.member_id).toBe(memberAiRef('mem_secret_123'));
    expect(rows[0]?.member_id).not.toBe('mem_secret_123');

    const columns = await db.query<{column_name: string}>(`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_usage'
    `);
    const names = columns.map(column => column.column_name);
    expect(names.some(name => /prompt|question|answer|completion|text|content/i.test(name))).toBe(false);
  });

  test('uses the cheaper checker price for the neutrality pass', async () => {
    setEnv({
      AI_PRICE_INPUT_PER_MTOK: '10',
      AI_PRICE_OUTPUT_PER_MTOK: '10',
      AI_CHECK_PRICE_INPUT_PER_MTOK: '1',
      AI_CHECK_PRICE_OUTPUT_PER_MTOK: '1',
      AI_MONTHLY_CAP_USD: '10',
    });
    const result = await recordAiUsage({
      feature: 'check', model: 'haiku-test', inputTokens: 1_000_000, outputTokens: 0, db,
    });
    expect(result.costUsd).toBeCloseTo(1, 6);
  });

  test('the admin report breaks cost down per feature with caps and remaining', async () => {
    setEnv({AI_MONTHLY_CAP_USD: '2', AI_CAP_SUMMARY_USD: '1', AI_CAP_ASK_USD: '1'});
    await spend(0.2, 'summary');
    await spend(0.1, 'ask');
    const report = await getAiUsageReport(db);
    expect(report.monthlyCapUsd).toBe(2);
    expect(report.monthToDateUsd).toBeCloseTo(0.3, 6);
    expect(report.remainingUsd).toBeCloseTo(1.7, 6);
    expect(report.features.summary.costUsd).toBeCloseTo(0.2, 6);
    expect(report.features.ask.costUsd).toBeCloseTo(0.1, 6);
    expect(report.features.check.costUsd).toBe(0);
    expect(report.features.summary.remainingUsd).toBeCloseTo(0.8, 6);
    expect(report.killSwitch).toBe(false);
  });
});
