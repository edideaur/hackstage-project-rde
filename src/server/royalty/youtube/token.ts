import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';

function tokenKey(encoded: string) {
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) throw new Error('Expected a base64-encoded AES-256 key');
  return key;
}

export function encryptRefreshToken(token: string, workspaceId: string, encodedKey: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(encodedKey), nonce);
  cipher.setAAD(Buffer.from(workspaceId));
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return ['v1', nonce.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptRefreshToken(envelope: string, workspaceId: string, encodedKey: string) {
  const [version, nonce, tag, body, extra] = envelope.split('.');
  if (version !== 'v1' || !nonce || !tag || !body || extra !== undefined) throw new Error('Invalid token envelope');
  const iv = Buffer.from(nonce, 'base64url');
  const authTag = Buffer.from(tag, 'base64url');
  if (iv.length !== 12 || authTag.length !== 16) throw new Error('Invalid token envelope');
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(encodedKey), iv, {authTagLength: 16});
  decipher.setAAD(Buffer.from(workspaceId));
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}
