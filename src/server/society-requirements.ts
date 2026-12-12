// What each society requires before a member proposal can be submitted at a
// general assembly: the backing threshold, the submission checklist, the
// deadline and the cover-letter format.
//
// IMPORTANT: none of the values below has been confirmed from a society's
// statute yet. Everything unknown is `null` or carries `confirmed: false` and
// the placeholder text PLACEHOLDER. The pack builder treats a society as
// "ready" only when the threshold is a number AND its citation is found
// verbatim on the cited page of an ingested document (see verifyCitation).
// Nothing in this file may be shown to a member as official until then.
//
// How to fill a society in (see docs/submission-pack.md and docs/ingestion.md):
//   1. Ingest the statute as a `document` (type 'statute') with page-anchored
//      `chunk` rows, the same way the UPFR policy is ingested.
//   2. Set `threshold` and `thresholdCitation` ({document: <document.id>, page, quote}),
//      copying the quote verbatim from that page.
//   3. Replace each checklist item, the deadline and the cover-letter format with the
//      statute's wording, and flip `confirmed` to true per item.

import type {Database} from './db';

export const PLACEHOLDER = 'de confirmat din statut';

export type ThresholdCitation = {
  /** `document.id` of the ingested statute (or internal regulation). */
  document: string;
  page: number;
  quote: string;
};

export type ChecklistItem = {
  item: string;
  required: boolean;
  note: string;
  /** false = our working assumption, not yet confirmed from the statute. */
  confirmed: boolean;
};

export type CoverLetterFormat = {
  /** false = generic model letter, not the society's own format. */
  confirmed: boolean;
  addressee: string;
  subject: string;
  opening: string;
  closing: string;
  note: string;
};

export type SocietyRequirements = {
  societyId: string;
  threshold: number | null;
  thresholdCitation: ThresholdCitation | null;
  submissionChecklist: ChecklistItem[];
  deadlineNote: string;
  coverLetterFormat: CoverLetterFormat;
};

function placeholderChecklist(): ChecklistItem[] {
  const note = `${PLACEHOLDER}; ipoteză de lucru, nu cerință oficială.`;
  return [
    {item: 'Textul propunerii și motivarea, semnate de propunător', required: true, note, confirmed: false},
    {item: 'Lista susținătorilor cu numele lor și, dacă se cere, numărul de membru și semnătura', required: true, note, confirmed: false},
    {item: 'Dovada calității de membru a propunătorului', required: true, note, confirmed: false},
    {item: 'Surse și documente justificative', required: false, note, confirmed: false},
    {item: 'Depunerea la sediul sau adresa de e-mail indicată de societate, cu număr de înregistrare', required: true, note, confirmed: false},
  ];
}

function placeholderCoverLetter(societyName: string): CoverLetterFormat {
  return {
    confirmed: false,
    addressee: `Către ${societyName}, Consiliul de Administrație / Secretariatul Adunării Generale (${PLACEHOLDER})`,
    subject: 'Propunere pentru ordinea de zi a Adunării Generale',
    opening:
      'Subsemnatul/Subsemnata, membru al societății, vă transmit alăturat o propunere de introducere pe ordinea de zi a Adunării Generale, ' +
      'însoțită de lista membrilor care o susțin.',
    closing: 'Vă rog să confirmați primirea și înregistrarea propunerii. Cu stimă,',
    note: `Model generic. Formatul scrisorii este ${PLACEHOLDER}.`,
  };
}

function placeholderRequirements(societyId: string, societyName: string): SocietyRequirements {
  return {
    societyId,
    threshold: null,
    thresholdCitation: null,
    submissionChecklist: placeholderChecklist(),
    deadlineNote: `Termenul de depunere este ${PLACEHOLDER}. Verifică convocatorul adunării: data limită pentru propuneri apare acolo.`,
    coverLetterFormat: placeholderCoverLetter(societyName),
  };
}

const registry: Record<string, SocietyRequirements> = {
  upfr: placeholderRequirements('upfr', 'UPFR'),
  'ucmr-ada': placeholderRequirements('ucmr-ada', 'UCMR-ADA'),
  credidam: placeholderRequirements('credidam', 'CREDIDAM'),
};

/** Societies not listed above fall back to an all-placeholder entry. */
export function getSocietyRequirements(societyId: string, societyName = societyId.toUpperCase()): SocietyRequirements {
  return registry[societyId] ?? placeholderRequirements(societyId, societyName);
}

/** Test seam: replace one society's requirements; returns a restore function. */
export function overrideSocietyRequirements(requirements: SocietyRequirements) {
  const previous = registry[requirements.societyId];
  registry[requirements.societyId] = requirements;
  return () => {
    if (previous) registry[requirements.societyId] = previous;
    else delete registry[requirements.societyId];
  };
}

function normalizeQuote(value: string) {
  return value
    .normalize('NFC')
    .replace(/­/g, '')
    .replace(/[„”“"«»]/g, '"')
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * A citation counts only if the quote appears on the cited page of an ingested
 * document, using the same normalisation as the admin summary review.
 */
export async function verifyCitation(db: Database, citation: ThresholdCitation | null) {
  if (!citation || !citation.quote.trim() || !citation.document) return false;
  const chunks = await db.query<{text: string}>(
    'SELECT text FROM chunk WHERE document_id = $1 AND page = $2',
    [citation.document, citation.page],
  );
  if (chunks.length === 0) return false;
  const pageText = normalizeQuote(chunks.map(chunk => chunk.text).join(' '));
  return pageText.includes(normalizeQuote(citation.quote));
}

export type ThresholdStatus =
  | {state: 'unknown'; reason: string}
  | {state: 'unverified'; threshold: number; reason: string}
  | {state: 'confirmed'; threshold: number};

export async function resolveThreshold(db: Database, requirements: SocietyRequirements): Promise<ThresholdStatus> {
  const {threshold, thresholdCitation} = requirements;
  if (threshold === null || !Number.isInteger(threshold) || threshold < 1) {
    return {state: 'unknown', reason: `Pragul statutar este ${PLACEHOLDER}.`};
  }
  if (!thresholdCitation) {
    return {state: 'unverified', threshold, reason: 'Pragul nu are încă o citare din statut.'};
  }
  if (!(await verifyCitation(db, thresholdCitation))) {
    return {state: 'unverified', threshold, reason: 'Citarea din statut nu a putut fi verificată în documentul încărcat.'};
  }
  return {state: 'confirmed', threshold};
}
