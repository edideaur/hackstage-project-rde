#!/usr/bin/env bun
/**
 * Daily encrypted Postgres backup (EDI-60).
 *
 * pg_dump streams straight into `age` (or `gpg`); the plaintext dump never
 * touches disk. No secret is printed: connection strings are redacted from
 * error output and the encryption key is only read from the environment.
 *
 * Usage:
 *   DATABASE_URL=postgres://... \
 *   BACKUP_AGE_RECIPIENT=age1... \
 *   bun ./scripts/backup.ts [--out backups] [--retain-days 30]
 *
 *   # or GPG instead of age
 *   DATABASE_URL=... BACKUP_GPG_RECIPIENT=ops@example.org bun ./scripts/backup.ts
 *
 * Then upload the file to the EU bucket described in docs/security.md:
 *   aws s3 cp --sse AES256 "<file>" "s3://quorum-backups-eu/<file>"
 *
 * Local PGlite is for development only and is intentionally not backed up.
 */

import {chmod, mkdir, readdir, rename, stat, unlink} from 'node:fs/promises';
import {join, resolve} from 'node:path';

type Args = {outDir: string; retainDays: number; help: boolean};

function usage() {
  console.log(`Usage: bun ./scripts/backup.ts [--out <dir>] [--retain-days <n>]

Environment:
  DATABASE_URL              Postgres connection string (required)
  BACKUP_AGE_RECIPIENT      age public key, e.g. age1... (one of these)
  BACKUP_GPG_RECIPIENT      GPG recipient (one of these)
  BACKUP_DIR                Default output directory (default: backups)`);
}

function parseArgs(argv: string[]): Args {
  const args: Args = {outDir: Bun.env.BACKUP_DIR?.trim() || 'backups', retainDays: 30, help: false};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--out' || arg === '--out-dir') args.outDir = argv[++index] ?? args.outDir;
    else if (arg === '--retain-days') args.retainDays = Math.max(1, Number(argv[++index]) || args.retainDays);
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

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function redact(text: string, databaseUrl: string) {
  return text.split(databaseUrl).join('<DATABASE_URL>').trim();
}

async function prune(directory: string, retainDays: number) {
  const cutoff = Date.now() - retainDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const name of await readdir(directory)) {
    if (!/^quorum-.*\.(age|gpg)$/.test(name)) continue;
    const path = join(directory, name);
    const info = await stat(path);
    if (info.mtimeMs < cutoff) {
      await unlink(path);
      removed += 1;
    }
  }
  return removed;
}

const args = parseArgs(Bun.argv.slice(2));
if (args.help) {
  usage();
  process.exit(0);
}

const databaseUrl = Bun.env.DATABASE_URL?.trim();
if (!databaseUrl) fail('DATABASE_URL is required (PGlite development databases are not backed up).');
if (!/^postgres(ql)?:\/\//.test(databaseUrl)) fail('DATABASE_URL must be a postgres:// connection string.');
if (/[?&]password=/.test(databaseUrl)) fail('Put the password in the URL userinfo or .pgpass, not a query parameter.');

const ageRecipient = Bun.env.BACKUP_AGE_RECIPIENT?.trim();
const gpgRecipient = Bun.env.BACKUP_GPG_RECIPIENT?.trim();
if (Boolean(ageRecipient) === Boolean(gpgRecipient)) {
  fail('Set exactly one of BACKUP_AGE_RECIPIENT or BACKUP_GPG_RECIPIENT.');
}

const pgDump = requireCommand('pg_dump');
const encrypt = ageRecipient
  ? [requireCommand('age'), '--encrypt', '--recipient', ageRecipient]
  : [requireCommand('gpg'), '--batch', '--yes', '--trust-model', 'always', '--encrypt', '--recipient', gpgRecipient!, '--output', '-'];

const outDir = resolve(args.outDir);
await mkdir(outDir, {recursive: true, mode: 0o700});

const extension = ageRecipient ? 'age' : 'gpg';
const target = join(outDir, `quorum-${timestamp()}.dump.${extension}`);
const temporary = `${target}.part`;

// pg_dump -> encryptor -> file, all streaming.
const dump = Bun.spawn([pgDump, '--format=custom', '--no-owner', '--no-acl', databaseUrl], {
  stdout: 'pipe',
  stderr: 'pipe',
});
if (!dump.stdout || typeof dump.stdout === 'number') fail('Could not read pg_dump output.');
const dumpError = new Response(dump.stderr).text();

const encoder = Bun.spawn(encrypt, {stdin: dump.stdout, stdout: 'pipe', stderr: 'pipe'});
if (!encoder.stdout || typeof encoder.stdout === 'number') fail('Could not read encryptor output.');
const encoderError = new Response(encoder.stderr).text();

try {
  await Bun.write(temporary, encoder.stdout);
  const [dumpCode, encoderCode, dumpText, encoderText] = await Promise.all([
    dump.exited,
    encoder.exited,
    dumpError,
    encoderError,
  ]);
  if (dumpCode !== 0) throw new Error(`pg_dump failed: ${redact(dumpText, databaseUrl)}`);
  if (encoderCode !== 0) throw new Error(`Encryption failed: ${redact(encoderText, databaseUrl)}`);
  const size = (await stat(temporary)).size;
  if (size < 1024) throw new Error(`Backup looks too small (${size} bytes); refusing to keep it.`);
  await chmod(temporary, 0o600);
  await rename(temporary, target);
  console.log(`Backup written: ${target} (${size} bytes, ${extension})`);
  const removed = await prune(outDir, args.retainDays);
  if (removed > 0) console.log(`Pruned ${removed} backup(s) older than ${args.retainDays} days.`);
} catch (error) {
  await unlink(temporary).catch(() => {});
  fail(`Backup failed: ${redact(error instanceof Error ? error.message : String(error), databaseUrl)}`);
}
