// Virus-scan hook for membership proofs (EDI-48).
//
// scanProof() is the single place a scanner plugs in. It is called after type/size
// validation and before anything is stored.
//
// Optional ClamAV: set CLAMAV_HOST (and CLAMAV_PORT, default 3310) to scan every upload
// through clamd's INSTREAM command. When CLAMAV_HOST is NOT set, no scan happens and the
// result says so ("skipped") -- production deployments must configure a scanner (or an
// equivalent in the storage layer). When it is set but unreachable, the upload is refused
// (fail closed) rather than accepted unscanned.

export type ScanResult =
  | {status: 'clean'}
  | {status: 'skipped'}
  | {status: 'infected'; signature: string}
  | {status: 'error'; message: string};

const chunkSize = 64 * 1024;
const timeoutMs = 10_000;

export async function scanProof(bytes: Uint8Array): Promise<ScanResult> {
  const host = Bun.env.CLAMAV_HOST?.trim();
  if (!host) return {status: 'skipped'};
  const port = Number(Bun.env.CLAMAV_PORT ?? 3310) || 3310;
  try {
    return parseClamdReply(await clamdInstream(host, port, bytes));
  } catch (error) {
    return {status: 'error', message: error instanceof Error ? error.message : 'clamd unreachable'};
  }
}

export function parseClamdReply(reply: string): ScanResult {
  const text = reply.replace(/\0/g, '').trim();
  if (text.endsWith('OK')) return {status: 'clean'};
  const found = text.match(/^stream:\s*(.+)\s+FOUND$/);
  if (found) return {status: 'infected', signature: found[1]};
  return {status: 'error', message: `Unexpected clamd reply: ${text.slice(0, 120)}`};
}

function instreamPayload(bytes: Uint8Array) {
  const parts: Uint8Array[] = [new TextEncoder().encode('zINSTREAM\0')];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, chunk.length);
    parts.push(length, chunk);
  }
  parts.push(new Uint8Array(4));
  return Buffer.concat(parts);
}

function clamdInstream(host: string, port: number, bytes: Uint8Array) {
  const payload = instreamPayload(bytes);
  return new Promise<string>((resolve, reject) => {
    let reply = '';
    let settled = false;
    let sent = 0;
    let socket: Bun.Socket | undefined;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      action();
    };
    const timer = setTimeout(() => finish(() => {
      socket?.end();
      reject(new Error('clamd timed out'));
    }), timeoutMs);
    // socket.write may accept only part of the payload; drain() resumes from where it stopped.
    const pump = (target: Bun.Socket) => {
      while (sent < payload.length) {
        const written = target.write(payload.subarray(sent));
        if (written <= 0) return;
        sent += written;
      }
    };
    Bun.connect({
      hostname: host,
      port,
      socket: {
        open(opened) {
          socket = opened;
          pump(opened);
        },
        drain(drained) {
          pump(drained);
        },
        data(_socket, chunk) {
          reply += Buffer.from(chunk).toString('utf8');
          if (reply.includes('\0') || reply.includes('\n')) finish(() => resolve(reply));
        },
        close() {
          finish(() => (reply ? resolve(reply) : reject(new Error('clamd closed the connection'))));
        },
        error(_socket, error) {
          finish(() => reject(error));
        },
        connectError(_socket, error) {
          finish(() => reject(error));
        },
      },
    }).catch(error => finish(() => reject(error)));
  });
}
