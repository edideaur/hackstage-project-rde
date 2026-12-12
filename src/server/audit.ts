import {createHash, randomUUID} from 'node:crypto';
import {getDatabase} from './db';

// Single writer for the admin audit trail.
//
// audit_log is append-only: this module only INSERTs, and no route in the app
// updates or deletes a row. snapshots (`before`/`after`) are JSON values, and
// the client address is hashed with AUDIT_IP_SALT before it is stored, so the
// table never holds a raw IP.

export type AuditEvent = {
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  before?: unknown;
  after?: unknown;
  ipHash?: string | null;
  detail?: unknown;
};

export type IpServer = {
  requestIP: (request: Request) => {address?: string} | null | undefined;
};

const fallbackSalt = 'quorum-audit-development-salt';

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const salt = Bun.env.AUDIT_IP_SALT?.trim() || fallbackSalt;
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

// Bun.serve knows the connection address. Route handlers receive the server as
// a second argument; a direct handler call (tests, scripts) has no address.
export function requestIp(request: Request, server?: IpServer | null): string | null {
  const address = server?.requestIP(request)?.address;
  if (address) return address;
  const header = request.headers.get('x-quorum-auth-ip');
  return header?.split(',')[0]?.trim() || null;
}

function jsonParam(value: unknown) {
  if (value === undefined) return null;
  return JSON.stringify(value);
}

export async function logAudit(event: AuditEvent) {
  const db = await getDatabase();
  await db.query(
    `INSERT INTO audit_log
       (id, actor, action, object_type, object_id, detail, before, after, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      randomUUID(),
      event.actor.slice(0, 200),
      event.action.slice(0, 100),
      event.objectType.slice(0, 80),
      event.objectId.slice(0, 200),
      JSON.stringify(event.detail ?? {}),
      jsonParam(event.before),
      jsonParam(event.after),
      event.ipHash ?? null,
    ],
  );
}
