// Type and size checks for membership proof uploads (EDI-48).
// The declared Content-Type and file name are never trusted: the type comes from magic bytes.

export const maxProofBytes = 5 * 1024 * 1024;

export type ProofMime = 'application/pdf' | 'image/jpeg' | 'image/png';

export const proofExtension: Record<ProofMime, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

function startsWith(bytes: Uint8Array, signature: number[]) {
  return bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
}

export function sniffProofMime(bytes: Uint8Array): ProofMime | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  return null;
}

export type ProofValidation =
  | {ok: true; mime: ProofMime}
  | {ok: false; status: number; message: string};

export function validateProofBytes(bytes: Uint8Array): ProofValidation {
  if (bytes.length === 0) {
    return {ok: false, status: 400, message: 'Fișierul este gol. Alege un PDF, un JPEG sau un PNG.'};
  }
  if (bytes.length > maxProofBytes) {
    return {ok: false, status: 413, message: 'Fișierul depășește 5 MB. Redu dimensiunea sau fotografiază din nou la o rezoluție mai mică.'};
  }
  const mime = sniffProofMime(bytes);
  if (!mime) {
    return {ok: false, status: 415, message: 'Acceptăm doar PDF, JPEG sau PNG. Fișierul ales nu are unul dintre aceste formate.'};
  }
  return {ok: true, mime};
}
