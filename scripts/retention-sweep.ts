import {closeDatabase, ensureDatabase} from '../src/server/db';
import {describeRetention, retentionConfig, runRetentionSweep} from '../src/server/retention';

// Prints what the scheduled retention sweep would remove. Nothing is deleted
// unless --apply is passed:
//   PGLITE_DATA_DIR=/tmp/quorum-retention bun scripts/retention-sweep.ts
//   PGLITE_DATA_DIR=/tmp/quorum-retention bun scripts/retention-sweep.ts --apply
const apply = process.argv.includes('--apply');
const db = await ensureDatabase();
const result = await runRetentionSweep(db, new Date(), {dryRun: !apply});
console.log(JSON.stringify({
  mode: apply ? 'apply' : 'dry-run',
  at: new Date().toISOString(),
  config: retentionConfig(),
  result,
  summary: describeRetention(result),
}, null, 2));
await closeDatabase();
