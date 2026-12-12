// Builds the proposal submission pack: cover letter, proposal text, backers
// list (opted-in names only), checklist and deadline.
//
// Two rules hold throughout:
//   * Only backers with backing.named = true are ever read by name. Anonymous
//     backers are only counted, so their names cannot leak into any file.
//   * A pack is "ready" only when the society's statutory threshold is
//     confirmed (see society-requirements.ts) and the backing count reaches it.
//     Anything else is a clearly labelled preview. The app never records that a
//     proposal was submitted: the member sends the pack to the society herself.

import type {Database} from './db';
import {blocksToMarkdown, renderPdf, type Block} from './pack-pdf';
import {
  PLACEHOLDER,
  getSocietyRequirements,
  resolveThreshold,
  type SocietyRequirements,
  type ThresholdStatus,
} from './society-requirements';
import {createZip} from './zip-store';

export type PackReadiness = 'ready' | 'preview';

/**
 * Bump when the pack layout or the wording of a prepared document changes, so a
 * "prepared" record can be traced back to what the member downloaded. The value
 * is stored with every "prepared" row and audit entry.
 */
export const PACK_VERSION = 1;

export type PackData = {
  proposal: {
    id: string;
    title: string;
    summary: string;
    rationale: string;
    sources: Array<{label: string; url: string}>;
    status: string;
    createdAt: string;
  };
  society: {id: string; name: string; fullName: string};
  proposer: {id: string; name: string};
  backers: {total: number; anonymous: number; named: Array<{id: string; name: string}>};
  requirements: SocietyRequirements;
  threshold: ThresholdStatus;
  deadline: {assemblyTitle: string; proposalDeadline: string; isSample: boolean} | null;
  readiness: PackReadiness;
  previewReasons: string[];
  generatedAt: string;
};

type ProposalRow = {
  id: string;
  society_id: string;
  title: string;
  summary: string;
  rationale: string;
  sources: unknown;
  status: string;
  proposer_id: string | null;
  created_at: string | Date;
  society_name: string;
  society_full_name: string;
  proposer_name: string | null;
};

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return (value as T) ?? fallback;
}

function iso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function computeReadiness(threshold: ThresholdStatus, total: number): {readiness: PackReadiness; reasons: string[]} {
  if (threshold.state === 'unknown') return {readiness: 'preview', reasons: [threshold.reason]};
  if (threshold.state === 'unverified') return {readiness: 'preview', reasons: [threshold.reason]};
  if (total < threshold.threshold) {
    return {
      readiness: 'preview',
      reasons: [`Pragul statutar este ${threshold.threshold}, iar propunerea are ${total} susțineri.`],
    };
  }
  return {readiness: 'ready', reasons: []};
}

/** Returns null when the proposal does not exist. */
export async function loadPackData(db: Database, proposalId: string, now = new Date()): Promise<PackData | null> {
  const rows = await db.query<ProposalRow>(`
    SELECT p.id, p.society_id, p.title, p.summary, p.rationale, p.sources, p.status, p.proposer_id, p.created_at,
           s.name AS society_name, s.full_name AS society_full_name, m.name AS proposer_name
    FROM proposal p
    JOIN society s ON s.id = p.society_id
    LEFT JOIN member m ON m.id = p.proposer_id
    WHERE p.id = $1 LIMIT 1
  `, [proposalId]);
  const row = rows[0];
  if (!row) return null;

  const count = await db.query<{total: number}>(
    'SELECT count(*)::int AS total FROM backing WHERE proposal_id = $1',
    [proposalId],
  );
  const total = count[0]?.total ?? 0;
  // Names are selected only for members who opted in (named = true).
  const named = await db.query<{id: string; name: string | null}>(`
    SELECT m.id, m.name FROM backing b JOIN member m ON m.id = b.member_id
    WHERE b.proposal_id = $1 AND b.named = true
    ORDER BY b.created_at, m.id
  `, [proposalId]);

  const requirements = getSocietyRequirements(row.society_id, row.society_name);
  const threshold = await resolveThreshold(db, requirements);
  const {readiness, reasons} = computeReadiness(threshold, total);

  const assemblies = await db.query<{title: string; proposal_deadline: string | Date; is_sample: boolean}>(`
    SELECT title, proposal_deadline, is_sample FROM assembly
    WHERE society_id = $1 AND status IN ('upcoming', 'today') AND proposal_deadline IS NOT NULL
    ORDER BY date LIMIT 1
  `, [row.society_id]);

  return {
    proposal: {
      id: row.id,
      title: row.title,
      summary: row.summary,
      rationale: row.rationale,
      sources: parseJson<Array<{label: string; url: string}>>(row.sources, []),
      status: row.status,
      createdAt: iso(row.created_at),
    },
    society: {id: row.society_id, name: row.society_name, fullName: row.society_full_name},
    proposer: {id: row.proposer_id ?? '', name: row.proposer_name ?? 'Propunător'},
    backers: {
      total,
      anonymous: Math.max(0, total - named.length),
      named: named.map(member => ({id: member.id, name: member.name?.trim() || 'Membru fără nume afișat'})),
    },
    requirements,
    threshold,
    deadline: assemblies[0]
      ? {
          assemblyTitle: assemblies[0].title,
          proposalDeadline: iso(assemblies[0].proposal_deadline),
          isSample: assemblies[0].is_sample,
        }
      : null,
    readiness,
    previewReasons: reasons,
    generatedAt: now.toISOString(),
  };
}

const dateFormat = new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'});
const formatDate = (value: string) => dateFormat.format(new Date(value));

function previewNotice(data: PackData): Block[] {
  if (data.readiness === 'ready') return [];
  return [
    {
      type: 'notice',
      text:
        'PREVIZUALIZARE: acest pachet NU este pregătit pentru depunere. ' +
        data.previewReasons.join(' ') +
        ' Nu îl trimite societății ca document oficial.',
    },
  ];
}

function thresholdLine(data: PackData) {
  if (data.threshold.state === 'confirmed') {
    const citation = data.requirements.thresholdCitation;
    return `Pragul prevăzut de statut: ${data.threshold.threshold} susțineri` +
      (citation ? ` (${citation.document}, p. ${citation.page}: „${citation.quote}”).` : '.');
  }
  return `Pragul statutar este ${PLACEHOLDER}.`;
}

function deadlineLines(data: PackData) {
  const lines = [data.requirements.deadlineNote];
  if (data.deadline) {
    lines.push(
      `Din convocatorul adunării „${data.deadline.assemblyTitle}”: propunerile se primesc până la ${formatDate(data.deadline.proposalDeadline)}` +
        (data.deadline.isSample ? ' (dată demonstrativă, nu o dată oficială).' : '.'),
    );
  }
  return lines;
}

function backersSentence(data: PackData) {
  const {total, named, anonymous} = data.backers;
  if (total === 0) return 'Propunerea nu are încă susțineri.';
  return `Propunerea este susținută de ${total} membri. ${named.length} dintre ei au ales să apară cu numele în Anexa 2; ` +
    `ceilalți ${anonymous} au ales să rămână anonimi și nu sunt numiți în acest pachet.`;
}

function coverLetterBlocks(data: PackData): Block[] {
  const format = data.requirements.coverLetterFormat;
  const blocks: Block[] = [...previewNotice(data)];
  if (!format.confirmed) {
    blocks.push({type: 'small', text: `Format orientativ: ${format.note}`});
  }
  blocks.push(
    {type: 'p', text: `Data: ${formatDate(data.generatedAt)}        Nr. înregistrare societate: ____________`},
    {type: 'gap'},
    {type: 'p', text: format.addressee},
    {type: 'p', text: `Adresa societății: [de completat de propunător, ${PLACEHOLDER}]`},
    {type: 'gap'},
    {type: 'h2', text: `Subiect: ${format.subject}: ${data.proposal.title}`},
    {type: 'p', text: 'Doamnelor și domnilor,'},
    {type: 'p', text: format.opening},
    {type: 'p', text: `Propunerea: ${data.proposal.title}. ${data.proposal.summary}`},
    {type: 'p', text: backersSentence(data)},
    {type: 'p', text: thresholdLine(data)},
    {type: 'p', text: 'Anexe: 1. Textul propunerii, motivarea și sursele; 2. Lista susținătorilor.'},
    {type: 'p', text: format.closing},
    {type: 'gap'},
    {type: 'p', text: `${data.proposer.name || 'Propunător'}, membru ${data.society.name}`},
    {type: 'p', text: 'Număr de membru: ____________        Semnătura: ____________'},
    {type: 'gap'},
    {
      type: 'small',
      text:
        'Pregătit cu Quorum. Quorum nu depune propunerea: trimiterea către societate o face propunătorul. ' +
        'Quorum nu a verificat calitatea de membru a susținătorilor.',
    },
  );
  return blocks;
}

function proposalBlocks(data: PackData): Block[] {
  return [
    ...previewNotice(data),
    {type: 'h1', text: data.proposal.title},
    {type: 'small', text: `${data.society.fullName} (${data.society.name}) · propusă de ${data.proposer.name}`},
    {type: 'h2', text: 'Acțiunea solicitată'},
    {
      type: 'p',
      text: `Solicităm adunării generale să dezbată și să supună votului următoarea propunere: ${data.proposal.summary}`,
    },
    {type: 'h2', text: 'Rezumat'},
    {type: 'p', text: data.proposal.summary},
    {type: 'h2', text: 'Motivare'},
    {type: 'p', text: data.proposal.rationale},
    {type: 'h2', text: 'Surse'},
    ...(data.proposal.sources.length > 0
      ? data.proposal.sources.map((source): Block => ({type: 'bullet', text: `${source.label}: ${source.url}`}))
      : [{type: 'p', text: 'Nu sunt surse atașate.'} as Block]),
  ];
}

function backersBlocks(data: PackData): Block[] {
  const {named, total, anonymous} = data.backers;
  return [
    ...previewNotice(data),
    {type: 'h1', text: 'Anexa 2: Lista susținătorilor'},
    {type: 'p', text: `Total susțineri: ${total}.`},
    {type: 'h2', text: `Susținători care au ales să apară cu numele (${named.length})`},
    ...(named.length > 0
      ? named.map((member): Block => ({type: 'bullet', text: member.name}))
      : [{type: 'p', text: 'Niciun susținător nu a ales să apară cu numele.'} as Block]),
    {type: 'h2', text: 'Susținători anonimi'},
    {type: 'p', text: `${anonymous} membri susțin propunerea și au ales să nu fie numiți.`},
    {
      type: 'small',
      text:
        'Numele apar doar pentru membrii care au bifat explicit „Vreau să apar ca susținător”. ' +
        'Quorum nu a verificat calitatea de membru a susținătorilor; verificarea o face societatea.',
    },
  ];
}

function checklistBlocks(data: PackData): Block[] {
  const {requirements} = data;
  return [
    ...previewNotice(data),
    {type: 'h1', text: `Lista de verificare: ${data.society.name}`},
    {
      type: 'notice',
      text: requirements.submissionChecklist.every(item => item.confirmed)
        ? 'Cerințe confirmate din statut.'
        : `Cerințele marcate „neconfirmat” sunt ipoteze de lucru, ${PLACEHOLDER}. Nu le prezenta ca oficiale.`,
    },
    {type: 'h2', text: 'Prag'},
    {type: 'p', text: `${thresholdLine(data)} Susțineri acum: ${data.backers.total}.`},
    {type: 'h2', text: 'Ce trebuie depus'},
    ...requirements.submissionChecklist.map((item): Block => ({
      type: 'bullet',
      text: `[ ] ${item.item} (${item.required ? 'obligatoriu' : 'opțional'}${item.confirmed ? '' : ', neconfirmat'}). ${item.note}`,
    })),
    {type: 'h2', text: 'Termen'},
    ...deadlineLines(data).map((text): Block => ({type: 'p', text})),
  ];
}

function readmeText(data: PackData, files: string[]) {
  const status = data.readiness === 'ready' ? 'PREGĂTIT (prag atins)' : 'PREVIZUALIZARE (nu este pregătit pentru depunere)';
  return [
    `Pachet de depunere Quorum: ${data.proposal.title}`,
    `Societate: ${data.society.name}`,
    `Versiune pachet: ${PACK_VERSION}`,
    `Stare: ${status}`,
    ...data.previewReasons.map(reason => `- ${reason}`),
    '',
    'Conținut:',
    ...files.map(file => `- ${file}`),
    '',
    'Quorum nu depune propunerea și nu înregistrează depunerea. Trimite pachetul tu, conform listei de verificare.',
    `Generat: ${data.generatedAt}`,
    '',
  ].join('\n');
}

export type BuiltPack = {
  readiness: PackReadiness;
  packVersion: number;
  coverPdf: Uint8Array;
  zip: Uint8Array;
  fileNames: string[];
  zipFileName: string;
  coverFileName: string;
};

const encoder = new TextEncoder();

export async function buildCoverLetterPdf(data: PackData) {
  return renderPdf({
    title: `Scrisoare de însoțire: ${data.proposal.title}`,
    footer: `Quorum · ${data.society.name} · ${data.readiness === 'ready' ? 'pregătit' : 'PREVIZUALIZARE, nu este pregătit pentru depunere'}`,
    blocks: coverLetterBlocks(data),
  });
}

export async function buildPack(data: PackData): Promise<BuiltPack> {
  const prefix = data.readiness === 'ready' ? '' : 'PREVIZUALIZARE-';
  const footer = `Quorum · ${data.society.name} · ${data.proposal.id} · ${
    data.readiness === 'ready' ? 'pregătit' : 'PREVIZUALIZARE, nu este pregătit pentru depunere'
  }`;
  const pdf = (title: string, blocks: Block[]) => renderPdf({title, footer, blocks});

  const cover = await buildCoverLetterPdf(data);
  const proposal = proposalBlocks(data);
  const backers = backersBlocks(data);
  const checklist = checklistBlocks(data);

  const files: Array<{name: string; data: Uint8Array}> = [
    {name: `${prefix}01-scrisoare-de-insotire.pdf`, data: cover},
    {name: `${prefix}02-propunere.pdf`, data: await pdf(data.proposal.title, proposal)},
    {name: `${prefix}02-propunere.md`, data: encoder.encode(blocksToMarkdown(proposal))},
    {name: `${prefix}03-sustinatori.pdf`, data: await pdf('Lista susținătorilor', backers)},
    {name: `${prefix}03-sustinatori.md`, data: encoder.encode(blocksToMarkdown(backers))},
    {name: `${prefix}04-lista-de-verificare.pdf`, data: await pdf('Lista de verificare', checklist)},
    {name: `${prefix}04-lista-de-verificare.md`, data: encoder.encode(blocksToMarkdown(checklist))},
  ];
  const names = files.map(file => file.name);
  files.unshift({name: `${prefix}00-CITESTE-MAI-INTAI.txt`, data: encoder.encode(readmeText(data, names))});

  const slug = data.proposal.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60);
  return {
    readiness: data.readiness,
    packVersion: PACK_VERSION,
    coverPdf: cover,
    zip: createZip(files, new Date(data.generatedAt)),
    fileNames: files.map(file => file.name),
    zipFileName: data.readiness === 'ready' ? `pachet-depunere-${slug}.zip` : `previzualizare-pachet-${slug}.zip`,
    coverFileName: data.readiness === 'ready' ? `scrisoare-de-insotire-${slug}.pdf` : `previzualizare-scrisoare-${slug}.pdf`,
  };
}
