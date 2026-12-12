import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// No network: PGlite in memory, proofs in a temp directory, clamd faked on localhost.
Bun.env.PGLITE_DATA_DIR = 'memory://';
delete Bun.env.DATABASE_URL;
delete Bun.env.CLAMAV_HOST;

const {ensureDatabase, closeDatabase} = await import('./db');
const {LocalProofStorage, setProofStorage} = await import('./proof-storage');
const {maxProofBytes, sniffProofMime, validateProofBytes} = await import('./proof-validation');
const proof = await import('./membership-proof');
const {parseClamdReply} = await import('./proof-scan');
const {createAdminRoutes} = await import('./admin-api');
const {memberMembershipProofRoutes} = await import('./member-membership-proof-api');
const {memberApiRoutes} = await import('./member-api');

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const pdf = new TextEncoder().encode('%PDF-1.4\n% synthetic test file\n');
const admin = {id: 'admin-1', name: 'Admin', email: 'admin@example.test'};
const adminAuth = {api: {getSession: async () => ({user: admin})}};
const anonAuth = {api: {getSession: async () => null}};

let storageDir = '';
let db: Awaited<ReturnType<typeof ensureDatabase>>;
let societyId = '';

async function newMember(withMembership = true, memberNumber: string | null = '12345') {
  const id = `mem_${randomUUID()}`;
  const token = `${randomUUID()}${randomUUID()}`;
  await db.query(`INSERT INTO member (id, name, language, consent_at) VALUES ($1, 'Test Member', 'ro', now())`, [id]);
  await db.query(
    `INSERT INTO member_session (token_hash, member_id, expires_at) VALUES ($1, $2, now() + interval '1 day')`,
    [createHash('sha256').update(token).digest('hex'), id],
  );
  if (withMembership) {
    await db.query(`INSERT INTO membership (member_id, society_id, member_number) VALUES ($1, $2, $3)`, [id, societyId, memberNumber]);
  }
  return {id, cookie: `quorum_member=${token}`};
}

function uploadRequest(cookie: string | null, society: string, bytes: Uint8Array, name = 'dovada.png') {
  const form = new FormData();
  form.set('society_id', society);
  form.set('file', new File([bytes as Uint8Array<ArrayBuffer>], name));
  return new Request('http://localhost/api/member/membership-proof', {
    method: 'POST',
    body: form,
    headers: cookie ? {cookie} : undefined,
  });
}

const upload = (request: Request) => memberMembershipProofRoutes['/api/member/membership-proof'].POST(request);
const proofRow = async (memberId: string) =>
  (await db.query<{id: string; status: string; storage_key: string; delete_after: string | null}>(
    'SELECT id, status, storage_key, delete_after FROM membership_proof WHERE member_id = $1', [memberId]))[0];
const membershipRow = async (memberId: string) =>
  (await db.query<{status: string; rejection_reason: string | null; verified_at: string | null; verified_by: string | null}>(
    'SELECT status, rejection_reason, verified_at, verified_by FROM membership WHERE member_id = $1', [memberId]))[0];
const auditFor = (memberId: string) =>
  db.query<{actor: string; action: string; object_type: string; detail: Record<string, unknown>}>(
    `SELECT actor, action, object_type, detail FROM audit_log WHERE object_id LIKE $1 ORDER BY at, id`, [`${memberId}:%`]);

beforeAll(async () => {
  storageDir = await mkdtemp(join(tmpdir(), 'quorum-proofs-test-'));
  setProofStorage(new LocalProofStorage(storageDir));
  db = await ensureDatabase();
  societyId = (await db.query<{id: string}>('SELECT id FROM society ORDER BY sort_order LIMIT 1'))[0].id;
});

afterAll(async () => {
  setProofStorage(undefined);
  await closeDatabase();
  await rm(storageDir, {recursive: true, force: true});
});

describe('magic-byte validation', () => {
  test('recognises PDF, JPEG and PNG by content', () => {
    expect(sniffProofMime(pdf)).toBe('application/pdf');
    expect(sniffProofMime(jpeg)).toBe('image/jpeg');
    expect(sniffProofMime(png)).toBe('image/png');
  });

  test('rejects text, HTML and SVG whatever the name or type says', () => {
    for (const text of ['hello', '<html><script>alert(1)</script>', '<svg xmlns="http://www.w3.org/2000/svg"/>']) {
      const result = validateProofBytes(new TextEncoder().encode(text));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(415);
    }
  });

  test('a text file named .png with an image content type is refused by the upload endpoint', async () => {
    const member = await newMember();
    const form = new FormData();
    form.set('society_id', societyId);
    form.set('file', new File(['this is not an image'], 'card.png', {type: 'image/png'}));
    const response = await upload(new Request('http://localhost/x', {method: 'POST', body: form, headers: {cookie: member.cookie}}));
    expect(response.status).toBe(415);
    expect(await proofRow(member.id)).toBeUndefined();
    expect((await membershipRow(member.id)).status).toBe('claimed');
    expect(await readdir(storageDir)).toEqual(expect.not.arrayContaining(['card.png']));
  });

  test('enforces the 5 MB limit', async () => {
    const big = new Uint8Array(maxProofBytes + 1);
    big.set(png);
    const result = validateProofBytes(big);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(413);

    const exact = new Uint8Array(maxProofBytes);
    exact.set(png);
    expect(validateProofBytes(exact).ok).toBe(true);

    const member = await newMember();
    const response = await upload(uploadRequest(member.cookie, societyId, big));
    expect(response.status).toBe(413);
    expect(await proofRow(member.id)).toBeUndefined();
  });

  test('rejects an empty file', () => {
    expect(validateProofBytes(new Uint8Array()).ok).toBe(false);
  });
});

describe('status transitions', () => {
  test('follows claimed -> pending -> verified | rejected', () => {
    const {nextMembershipStatus} = proof;
    expect(nextMembershipStatus('claimed', 'upload')).toBe('pending');
    expect(nextMembershipStatus('pending', 'upload')).toBe('pending');
    expect(nextMembershipStatus('pending', 'approve')).toBe('verified');
    expect(nextMembershipStatus('pending', 'reject')).toBe('rejected');
    expect(nextMembershipStatus('rejected', 'upload')).toBe('pending');
    expect(nextMembershipStatus('claimed', 'approve')).toBeNull();
    expect(nextMembershipStatus('rejected', 'approve')).toBeNull();
    expect(nextMembershipStatus('verified', 'upload')).toBeNull();
    expect(nextMembershipStatus('verified', 'reject')).toBeNull();
  });

  test('upload -> pending, replace keeps one proof and removes the old file, approve verifies', async () => {
    const member = await newMember();
    const first = await upload(uploadRequest(member.cookie, societyId, png, '../../etc/passwd.png'));
    expect(first.status).toBe(200);
    const firstRow = await proofRow(member.id);
    expect(firstRow.status).toBe('pending');
    expect((await membershipRow(member.id)).status).toBe('pending');
    // Stored under a random key, never the member-provided name.
    expect(firstRow.storage_key).toMatch(/^[a-f0-9]{48}$/);
    expect(await readdir(storageDir)).toContain(firstRow.storage_key);

    expect((await upload(uploadRequest(member.cookie, societyId, jpeg))).status).toBe(200);
    const second = await proofRow(member.id);
    expect(second.storage_key).not.toBe(firstRow.storage_key);
    expect(await readdir(storageDir)).not.toContain(firstRow.storage_key);
    expect((await db.query('SELECT 1 FROM membership_proof WHERE member_id = $1', [member.id])).length).toBe(1);

    const decision = await proof.decideProof(db, second.id, 'approve', '', admin.email);
    expect(decision).toEqual({ok: true, status: 'verified'});
    const membership = await membershipRow(member.id);
    expect(membership.status).toBe('verified');
    expect(membership.verified_at).not.toBeNull();
    expect(membership.verified_by).toBe(admin.email);
    expect((await proofRow(member.id)).delete_after).not.toBeNull();

    // Verified is final: no new upload, no second decision.
    expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(409);
    expect((await proof.decideProof(db, second.id, 'reject', 'Motiv suficient de lung', admin.email)).ok).toBe(false);
  });

  test('reject needs a reason, tells the member, and a new upload goes back to pending', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, pdf, 'extras.pdf'));
    const row = await proofRow(member.id);

    const noReason = await proof.decideProof(db, row.id, 'reject', '   ', admin.email);
    expect(noReason.ok).toBe(false);
    expect((await membershipRow(member.id)).status).toBe('pending');

    const reason = 'Numărul de membru nu se vede. Încarcă un extras în care apare numărul tău.';
    expect(await proof.decideProof(db, row.id, 'reject', reason, admin.email)).toEqual({ok: true, status: 'rejected'});
    expect(await proof.decideProof(db, row.id, 'reject', reason, admin.email)).toMatchObject({ok: false, status: 409});
    expect(await membershipRow(member.id)).toMatchObject({status: 'rejected', rejection_reason: reason, verified_at: null});

    const listed = await memberApiRoutes['/api/member/memberships'].GET(
      new Request('http://localhost/api/member/memberships', {headers: {cookie: member.cookie}}),
    );
    const body = await listed.json() as {memberships: Array<Record<string, unknown>>};
    expect(body.memberships[0]).toMatchObject({
      societyId, memberNumber: '12345', status: 'rejected', rejectionReason: reason, verifiedAt: null,
    });

    expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(200);
    expect(await membershipRow(member.id)).toMatchObject({status: 'pending', rejection_reason: null});
  });

  test('upload needs a session and an existing membership', async () => {
    expect((await upload(uploadRequest(null, societyId, png))).status).toBe(401);
    const member = await newMember(false);
    expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(404);
  });

  test('changing the member number drops a verified membership back to claimed', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    await proof.decideProof(db, (await proofRow(member.id)).id, 'approve', '', admin.email);
    const save = (number: string) => memberApiRoutes['/api/member/memberships'].POST(new Request('http://localhost/x', {
      method: 'POST',
      headers: {cookie: member.cookie, 'content-type': 'application/json'},
      body: JSON.stringify({societies: [societyId], memberNumbers: {[societyId]: number}}),
    }));
    await save('12345');
    expect((await membershipRow(member.id)).status).toBe('verified');
    await save('99999');
    expect(await membershipRow(member.id)).toMatchObject({status: 'claimed', verified_at: null});
  });
});

describe('proof files are admin-only', () => {
  async function pendingProof() {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    return {member, row: await proofRow(member.id)};
  }
  const fileUrl = (id: string) => `http://localhost/api/admin/membership-proof/${id}/file`;
  const fileRequest = (id: string, headers: Record<string, string> = {}) => {
    const request = new Request(fileUrl(id), {headers}) as Request & {params: {id: string}};
    request.params = {id};
    return request;
  };

  test('anonymous, signed-out and member sessions get 403 on every admin proof endpoint', async () => {
    const {member, row} = await pendingProof();
    const routes = createAdminRoutes(anonAuth);
    for (const headers of [{} as Record<string, string>, {cookie: member.cookie}]) {
      expect((await routes['/api/admin/membership-proofs'].GET(new Request('http://localhost/x', {headers}))).status).toBe(403);
      expect((await routes['/api/admin/membership-proof/:id/file'].GET(fileRequest(row.id, headers) as never)).status).toBe(403);
      const decision = await routes['/api/admin/membership-proof/decision'].POST(new Request('http://localhost/x', {
        method: 'POST', headers, body: JSON.stringify({id: row.id, decision: 'approve'}),
      }));
      expect(decision.status).toBe(403);
    }
    expect((await membershipRow(member.id)).status).toBe('pending');
    // Without any admin auth configured the endpoints are closed too.
    expect((await createAdminRoutes(null)['/api/admin/membership-proof/:id/file'].GET(fileRequest(row.id) as never)).status).toBe(503);
  });

  test('an admin session streams the file inline with safe headers and the queue shows member number and society', async () => {
    const {member, row} = await pendingProof();
    const routes = createAdminRoutes(adminAuth);
    const response = await routes['/api/admin/membership-proof/:id/file'].GET(fileRequest(row.id) as never);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-disposition')).toStartWith('inline');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);

    const queue = await (await routes['/api/admin/membership-proofs'].GET(new Request('http://localhost/x'))).json() as {
      proofs: Array<Record<string, unknown>>;
    };
    const entry = queue.proofs.find(item => item.id === row.id);
    expect(entry).toMatchObject({memberNumber: '12345', societyId, memberName: 'Test Member', suggestion: null});
    expect(entry?.fileUrl).toBe(`/api/admin/membership-proof/${row.id}/file`);
    expect(JSON.stringify(entry)).not.toContain(row.storage_key);
    expect((await auditFor(member.id)).map(item => item.action)).toContain('membership.proof_view');
  });
});

describe('audit log', () => {
  test('every decision writes actor, action, object type and before/after, never file contents', async () => {
    const approved = await newMember();
    await upload(uploadRequest(approved.cookie, societyId, png));
    const approvedRow = await proofRow(approved.id);
    const rejected = await newMember();
    await upload(uploadRequest(rejected.cookie, societyId, pdf));
    const rejectedRow = await proofRow(rejected.id);

    const routes = createAdminRoutes(adminAuth);
    const decide = (id: string, decision: string, reason?: string) => routes['/api/admin/membership-proof/decision'].POST(
      new Request('http://localhost/x', {method: 'POST', body: JSON.stringify({id, decision, reason})}),
    );
    expect((await decide(approvedRow.id, 'approve')).status).toBe(200);
    expect((await decide(rejectedRow.id, 'reject', 'x')).status).toBe(400);
    expect((await decide(rejectedRow.id, 'reject', 'Încarcă o fotografie clară a cardului de membru.')).status).toBe(200);
    expect((await decide(rejectedRow.id, 'approve')).status).toBe(409);
    expect((await decide(rejectedRow.id, 'maybe')).status).toBe(400);

    const approveAudit = (await auditFor(approved.id)).find(item => item.action === 'membership.proof_approve');
    expect(approveAudit).toMatchObject({actor: admin.email, object_type: 'membership'});
    expect(approveAudit?.detail).toMatchObject({before: {status: 'pending'}, after: {status: 'verified'}, proofId: approvedRow.id});

    const rejectAudit = (await auditFor(rejected.id)).find(item => item.action === 'membership.proof_reject');
    expect(rejectAudit).toMatchObject({actor: admin.email, object_type: 'membership'});
    expect(rejectAudit?.detail).toMatchObject({
      before: {status: 'pending'}, after: {status: 'rejected'}, reason: 'Încarcă o fotografie clară a cardului de membru.',
    });
    const serialized = JSON.stringify([...await auditFor(approved.id), ...await auditFor(rejected.id)]);
    expect(serialized).not.toContain('synthetic test file');
    expect(serialized).not.toContain(approvedRow.storage_key);
    // The upload itself is audited as well.
    expect((await auditFor(approved.id)).map(item => item.action)).toContain('membership.proof_upload');
  });
});

describe('retention', () => {
  test('deleteExpiredProofs removes the file and the row after delete_after, keeping verified_at', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    const row = await proofRow(member.id);
    await proof.decideProof(db, row.id, 'approve', '', admin.email);

    // Inside the retention window nothing is deleted.
    expect(await proof.deleteExpiredProofs(db, new Date())).toBe(0);
    expect(await readdir(storageDir)).toContain(row.storage_key);

    const later = new Date(Date.now() + (proof.retentionDays() + 1) * 24 * 60 * 60 * 1000);
    expect(await proof.deleteExpiredProofs(db, later)).toBeGreaterThanOrEqual(1);
    expect(await readdir(storageDir)).not.toContain(row.storage_key);
    expect(await proofRow(member.id)).toBeUndefined();
    const membership = await membershipRow(member.id);
    expect(membership.status).toBe('verified');
    expect(membership.verified_at).not.toBeNull();
    expect((await auditFor(member.id)).map(item => item.action)).toContain('membership.proof_deleted');
  });

  test('pending proofs are never expired and PROOF_RETENTION_DAYS is honoured', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    const row = await proofRow(member.id);
    await proof.deleteExpiredProofs(db, new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000));
    expect(await proofRow(member.id)).toBeDefined();

    Bun.env.PROOF_RETENTION_DAYS = '7';
    expect(proof.retentionDays()).toBe(7);
    Bun.env.PROOF_RETENTION_DAYS = 'abc';
    expect(proof.retentionDays()).toBe(30);
    delete Bun.env.PROOF_RETENTION_DAYS;
    expect(proof.retentionDays()).toBe(30);
    expect(row.delete_after).toBeNull();
  });

  test('account deletion removes the proof file', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    const row = await proofRow(member.id);
    const response = await memberApiRoutes['/api/member/account'].DELETE(
      new Request('http://localhost/x', {
        method: 'DELETE',
        headers: {cookie: member.cookie, 'content-type': 'application/json'},
        body: JSON.stringify({confirm: 'ȘTERGE'}),
      }),
    );
    expect(response.status).toBe(200);
    expect(await readdir(storageDir)).not.toContain(row.storage_key);
    expect(await proofRow(member.id)).toBeUndefined();
  });

  test('removing a society from the account removes its proof file', async () => {
    const member = await newMember();
    await upload(uploadRequest(member.cookie, societyId, png));
    const row = await proofRow(member.id);
    await memberApiRoutes['/api/member/memberships'].POST(new Request('http://localhost/x', {
      method: 'POST',
      headers: {cookie: member.cookie, 'content-type': 'application/json'},
      body: JSON.stringify({societies: [], memberNumbers: {}}),
    }));
    expect(await readdir(storageDir)).not.toContain(row.storage_key);
  });
});

describe('virus scan hook', () => {
  test('parses clamd replies', () => {
    expect(parseClamdReply('stream: OK\0')).toEqual({status: 'clean'});
    expect(parseClamdReply('stream: Eicar-Test-Signature FOUND\0')).toEqual({status: 'infected', signature: 'Eicar-Test-Signature'});
    expect(parseClamdReply('INSTREAM size limit exceeded. ERROR').status).toBe('error');
  });

  async function withFakeClamd(reply: string, run: () => Promise<void>) {
    let received = 0;
    const listener = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data(socket, chunk) {
          received += chunk.length;
          // Terminating zero-length chunk: the last four bytes are zero.
          if (chunk.length >= 4 && chunk.subarray(chunk.length - 4).every(byte => byte === 0)) {
            socket.write(reply);
            socket.end();
          }
        },
      },
    });
    Bun.env.CLAMAV_HOST = '127.0.0.1';
    Bun.env.CLAMAV_PORT = String(listener.port);
    try {
      await run();
      expect(received).toBeGreaterThan(0);
    } finally {
      delete Bun.env.CLAMAV_HOST;
      delete Bun.env.CLAMAV_PORT;
      listener.stop(true);
    }
  }

  test('an infected file is refused and nothing is stored', async () => {
    const member = await newMember();
    await withFakeClamd('stream: Eicar-Test-Signature FOUND\0', async () => {
      expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(422);
    });
    expect(await proofRow(member.id)).toBeUndefined();
    expect((await membershipRow(member.id)).status).toBe('claimed');
  });

  test('a clean reply lets the upload through', async () => {
    const member = await newMember();
    await withFakeClamd('stream: OK\0', async () => {
      expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(200);
    });
    expect((await proofRow(member.id)).status).toBe('pending');
  });

  test('a configured but unreachable scanner fails closed', async () => {
    const member = await newMember();
    Bun.env.CLAMAV_HOST = '127.0.0.1';
    Bun.env.CLAMAV_PORT = '1';
    try {
      expect((await upload(uploadRequest(member.cookie, societyId, png))).status).toBe(503);
    } finally {
      delete Bun.env.CLAMAV_HOST;
      delete Bun.env.CLAMAV_PORT;
    }
    expect(await proofRow(member.id)).toBeUndefined();
  });
});
