import {randomBytes} from 'node:crypto';
import {chmod, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

// Private storage for membership proofs (EDI-48).
//
// Rules every implementation follows:
//  - Objects are addressed only by a random key made here (newProofKey). A member-provided
//    file name never reaches the file system or the bucket.
//  - Nothing here is reachable over HTTP. The only reader is the admin-gated endpoint in
//    admin-membership-api.ts, which calls get() after checking the admin session.
//
// Backend selection (environment):
//  - S3_BUCKET set      -> S3-compatible object storage (use an EU region / EU provider).
//  - otherwise          -> local directory PROOF_STORAGE_DIR (default data/proofs), which is
//                          outside every route in server.ts and ignored by git.

export type StoredProof = {bytes: Uint8Array};

export interface ProofStorage {
  readonly kind: 'local' | 's3';
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<StoredProof | null>;
  delete(key: string): Promise<void>;
}

const keyPattern = /^[a-f0-9]{48}$/;

export function newProofKey() {
  return randomBytes(24).toString('hex');
}

export function isValidProofKey(key: string) {
  return keyPattern.test(key);
}

function assertKey(key: string) {
  if (!isValidProofKey(key)) throw new Error('Invalid proof storage key.');
}

export class LocalProofStorage implements ProofStorage {
  readonly kind = 'local' as const;
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = resolve(dir);
  }

  private path(key: string) {
    assertKey(key);
    return join(this.dir, key);
  }

  async put(key: string, bytes: Uint8Array) {
    const path = this.path(key);
    await mkdir(this.dir, {recursive: true, mode: 0o700});
    await writeFile(path, bytes, {mode: 0o600});
    await chmod(path, 0o600);
  }

  async get(key: string) {
    try {
      return {bytes: new Uint8Array(await readFile(this.path(key)))};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string) {
    await rm(this.path(key), {force: true});
  }
}

// S3-compatible storage through Bun's built-in client. NOT exercised against a real
// bucket in this repository's tests; verify it against your provider before enabling.
//
//   S3_BUCKET             bucket name (private; block all public access)
//   S3_ENDPOINT           e.g. https://s3.eu-central-1.amazonaws.com or an EU provider endpoint
//   S3_REGION             e.g. eu-central-1
//   S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY
//   S3_PREFIX             optional key prefix, default "membership-proofs/"
//
// Enable server-side encryption and a bucket lifecycle rule as a backstop to
// deleteExpiredProofs(); keep the bucket in an EU region for GDPR.
export class S3ProofStorage implements ProofStorage {
  readonly kind = 's3' as const;
  private readonly client: Bun.S3Client;
  private readonly prefix: string;

  constructor(env: Record<string, string | undefined>) {
    this.client = new Bun.S3Client({
      bucket: env.S3_BUCKET,
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    });
    this.prefix = env.S3_PREFIX ?? 'membership-proofs/';
  }

  async put(key: string, bytes: Uint8Array, mime: string) {
    assertKey(key);
    await this.client.write(this.prefix + key, bytes, {type: mime});
  }

  async get(key: string) {
    assertKey(key);
    const file = this.client.file(this.prefix + key);
    if (!(await file.exists())) return null;
    return {bytes: await file.bytes()};
  }

  async delete(key: string) {
    assertKey(key);
    await this.client.delete(this.prefix + key);
  }
}

let override: ProofStorage | undefined;
let cached: {signature: string; storage: ProofStorage} | undefined;

// Tests inject their own storage; pass undefined to go back to the environment.
export function setProofStorage(storage: ProofStorage | undefined) {
  override = storage;
}

export function getProofStorage(): ProofStorage {
  if (override) return override;
  const env = Bun.env;
  const bucket = env.S3_BUCKET?.trim();
  const dir = env.PROOF_STORAGE_DIR?.trim() || 'data/proofs';
  const signature = bucket ? `s3:${bucket}:${env.S3_ENDPOINT ?? ''}` : `local:${dir}`;
  if (cached?.signature !== signature) {
    cached = {signature, storage: bucket ? new S3ProofStorage(env) : new LocalProofStorage(dir)};
  }
  return cached.storage;
}
