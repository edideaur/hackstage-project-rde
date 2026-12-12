import {getDatabase} from './db';
import {submitProof} from './membership-proof';
import {getRequestMember} from './member-api';
import {maxProofBytes} from './proof-validation';

// POST /api/member/membership-proof  (multipart/form-data: society_id + file)
// Member session required. The uploaded file name is ignored; the type comes from magic bytes.

const noStore = {'Cache-Control': 'no-store'};
// Multipart framing adds a little on top of the file itself.
const maxBodyBytes = maxProofBytes + 64 * 1024;

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

async function uploadProof(request: Request) {
  const member = await getRequestMember(request);
  if (!member) return json({message: 'Trebuie să intri în cont.'}, 401);

  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBodyBytes) {
    return json({message: 'Fișierul depășește 5 MB. Redu dimensiunea și încearcă din nou.'}, 413);
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    return json({message: 'Trimite fișierul ca formular (multipart/form-data).'}, 415);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({message: 'Cererea nu este validă.'}, 400);
  }
  const societyId = form.get('society_id');
  const file = form.get('file');
  if (typeof societyId !== 'string' || !societyId) return json({message: 'Alege societatea.'}, 400);
  if (!(file instanceof File)) return json({message: 'Alege un fișier de încărcat.'}, 400);
  if (file.size > maxProofBytes) {
    return json({message: 'Fișierul depășește 5 MB. Redu dimensiunea sau fotografiază din nou la o rezoluție mai mică.'}, 413);
  }

  const db = await getDatabase();
  const result = await submitProof(db, member, societyId, new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) return json({message: result.message}, result.status);
  return json({status: result.status, societyId});
}

export const memberMembershipProofRoutes = {
  '/api/member/membership-proof': {POST: uploadProof},
};
