#!/usr/bin/env bun
/**
 * Restore drill for the encrypted Postgres backups (EDI-60).
 *
 * Restores a backup into a *scratch* database, checks the row counts, and
 * prints the elapsed time so the drill log can record RPO/RTO. It refuses to
 * touch a database that looks like production and never prints the connection
 * string or the decryption key.
 *
 * Usage:
 *   BACKUP_FILE=backups/quorum-20261212T020000Z.dump.age \
 *   BACKUP_AGE_IDENTITY=/secure/age-key.txt \
 *   SCRATCH_DATABASE_URL=postgres://.../quorum_restore_20261212 \
 *   bun ./scripts/restore-drill.ts
 *
 *   # Plain or GPG backup
 *   BACKUP_FILE=backups/quorum-....dump \
 *   SCRATCH_DATABASE_URL=... bun ./scripts/restore-drill.ts
 *
 * The scratch database must already exist and be empty. Create it in the same
 * EU region as production, never restore over production for a drill, and drop
 * it (plus any decrypted file) afterwards.
 */

import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

type Args = {force: boolean; help: boolean; file?: string};

function usage() {
  console.log(`Usage: bun ./scripts/restore-drill.ts [--file <backup>] [--force]

Environment:
  BACKUP_FILE               Backup to restore (or pass --file)
  BACKUP_AGE_IDENTITY       age identity file, for .age backups
  SCRATCH_DATABASE_URL      Empty scratch Postgres database (required)
  DATABASE_URL              Production URL, only for the safety comparison`);
}

function parseArgs(argv: string[]): Args {
  const args: Args = {force: false, help: false};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--force') args.force = true;
    else if (arg === '--file') args.file = argv[++index];
    else {
      console.error(`Unknown option: ${arg}`);
      usage();
      process.exit(2);
    }
  }
  return args;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function requireCommand(name: string) {
  const found = Bun.which(name);
  if (!found) fail(`Required command not found: ${name}`);
  return found;
}

function databaseKey(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url;
  }
}

async function decryptBackup(source: string) {
  if (!source.endsWith('.age') && !source.endsWith('.gpg')) return {file: source, cleanup: async () => {}};

  let command: string[];
  if (source.endsWith('.age')) {
    const identity = Bun.env.BACKUP_AGE_IDENTITY?.trim();
    if (!identity) fail('BACKUP_AGE_IDENTITY is required to decrypt an .age backup.');
    command = [requireCommand('age'), '--decrypt', '--identity', identity, source];
  } else {
    command = [requireCommand('gpg'), '--batch', '--yes', '--decrypt', '--output', '-', source];
  }

  const directory = await mkdtemp(join(tmpdir(), 'quorum-restore-'));
  const file = join(directory, 'restore.dump');
  const finish = async () => {
    await rm(directory, {recursive: true, force: true});
  };

  const proc = Bun.spawn(command, {stdout: 'pipe', stderr: 'pipe'});
  if (!proc.stdout || typeof proc.stdout === 'number') {
    await finish();
    fail('Could not read decrypted output.');
  }
  const errorText = new Response(proc.stderr).text();
  try {
    await Bun.write(file, proc.stdout);
    const [code, error] = await Promise.all([proc.exited, errorText]);
    if (code !== 0) {
      await finish();
      fail(`Decryption failed: ${error.trim()}`);
    }
    return {file, cleanup: finish};
  } catch (cause) {
    await finish();
    fail(`Decryption failed: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

const args = parseArgs(Bun.argv.slice(2));
if (args.help) {
  usage();
  process.exit(0);
}

const source = (args.file ?? Bun.env.BACKUP_FILE)?.trim();
if (!source) fail('Set BACKUP_FILE or pass --file <backup>.');
if (!(await Bun.file(source).exists())) fail(`Backup not found: ${source}`);

const scratch = Bun.env.SCRATCH_DATABASE_URL?.trim();
if (!scratch) fail('SCRATCH_DATABASE_URL is required; never drill against production.');
if (!/^postgres(ql)?:\/\//.test(scratch)) fail('SCRATCH_DATABASE_URL must be a postgres:// connection string.');

const production = Bun.env.DATABASE_URL?.trim();
if (production && databaseKey(production) === databaseKey(scratch)) {
  fail('SCRATCH_DATABASE_URL points at the same database as DATABASE_URL; refusing.');
}
const databaseName = new URL(scratch).pathname.replace(/^\//, '');
if (!/(scratch|restore|drill|test)/i.test(databaseName) && !args.force) {
  fail(`Database name "${databaseName}" does not look like a scratch database. Pass --force if this is a disposable database.`);
}

const pgRestore = requireCommand('pg_restore');
const psql = requireCommand('psql');

const started = performance.now();
const decrypted = await decryptBackup(source);
let failed = false;
try {
  const restore = Bun.spawn([pgRestore, '--no-owner', '--no-privileges', '--dbname', scratch, decrypted.file], {
    stdout: 'inherit',
    stderr: 'pipe',
  });
  const restoreError = new Response(restore.stderr).text();
  const [code, error] = await Promise.all([restore.exited, restoreError]);
  if (code !== 0) throw new Error(`pg_restore failed: ${error.trim()}`);

  console.log('Restored row counts (compare with production):');
  for (const table of ['member', 'proposal', 'backing', 'assembly']) {
    const query = Bun.spawn([psql, '--no-psqlrc', '-At', '--dbname', scratch, '-c', `SELECT count(*) FROM "${table}"`], {
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const stdout = new Response(query.stdout).text();
    const stderr = new Response(query.stderr).text();
    const [queryCode, value, queryError] = await Promise.all([query.exited, stdout, stderr]);
    if (queryCode === 0) console.log(`  ${table}: ${value.trim()}`);
    else console.log(`  ${table}: unavailable (${queryError.trim()})`);
  }

  const seconds = Math.round((performance.now() - started) / 1000);
  console.log(`Restore drill finished in ${seconds}s. Targets: RPO 24h (1h with PITR), RTO 4h.`);
  console.log('Now start the app against the scratch database, check /api/health and /api/societies, then drop the scratch database.');
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await decrypted.cleanup();
}
if (failed) process.exit(1);
