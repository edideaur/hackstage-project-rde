import type {Database} from './db';
import {societyAgenda, societyAssemblies} from './society-agenda';
import {societyDocumentChunks, societyDocumentSources} from './society-documents';

const upfrPolicyUrl =
  'https://upfr.ro/ro/wp-content/uploads/2026/05/Politica-Generala-de-Repartitie-UPFR-2026-05.02.2026.pdf';
const policySha256 = 'e3f9b27eea93ba820de794bab36883ddbcefe41bd3a1567f5ff66fa761c4be39';
const policyPath = 'data/documents/upfr-politica-2026.pdf';

// Shared by the seed and by scripts/precache-demo.ts, so the pre-generated demo
// JSON always points at the same committed document.
export const upfrPolicySource = {
  documentId: 'upfr-policy-2026',
  documentTitle: 'Politica Generală de Repartiție 2026',
  sourceUrl: upfrPolicyUrl,
  filePath: policyPath,
  sha256: policySha256,
  publishedAt: '2026-05-02',
} as const;

type SocietySeed = {
  id: string;
  name: string;
  fullName: string;
  rightsType: 'authors' | 'producers' | 'performers' | 'mixed';
  collects: string;
  represents: string;
  websiteUrl: string;
  statuteUrl?: string;
  policyUrl?: string;
  transparencyUrl?: string;
  proxyRules: Record<string, unknown>;
  sortOrder: number;
};

export const societySeeds: SocietySeed[] = [
  {
    id: 'upfr',
    name: 'UPFR',
    fullName: 'Uniunea Producătorilor de Fonograme din România — Asociația pentru Drepturi Conexe',
    rightsType: 'producers',
    collects: 'Drepturi conexe pentru fonograme și videograme folosite în radio, TV, internet și copie privată.',
    represents: 'Producătorii de înregistrări, membri și nemembri cu repertoriu declarat.',
    websiteUrl: 'https://upfr.ro',
    statuteUrl: 'https://upfr.ro',
    policyUrl: upfrPolicyUrl,
    transparencyUrl: 'https://upfr.ro',
    proxyRules: {
      maxMembersPerHolder: 2,
      hasMemberCap: true,
      holderEligibility: 'orice persoană participantă, nu neapărat membru UPFR',
      form: 'împuternicire semnată, trimisă prin e-mail sau poștă',
      deadline: 'înainte de începerea ședinței; statutul nu fixează un număr de zile',
      note: 'Statut UPFR 2026, art. 9.4 (III) și Anexa 2 art. 3: o persoană poate reprezenta cel mult 2 membri. Împuternicirea semnată se trimite înainte de ședință.',
      source: {
        url: 'https://upfr.ro/ro/wp-content/uploads/2026/07/Statut-UPFR-5712-17.02.2026-pt-UNBR.pdf',
        page: 10,
        section: '9.4 (III); Anexa 2 art. 3 (p. 34)',
      },
      status: 'confirmed',
    },
    sortOrder: 1,
  },
  {
    id: 'ucmr-ada',
    name: 'UCMR-ADA',
    fullName: 'Uniunea Compozitorilor și Muzicologilor din România — Asociația pentru Drepturi de Autor',
    rightsType: 'authors',
    collects: 'Drepturi de autor pentru interpretarea publică, radiodifuzare și reproducerea operelor muzicale.',
    represents: 'Compozitori, textieri și editori muzicali.',
    websiteUrl: 'https://ucmr-ada.ro',
    statuteUrl: 'https://ucmr-ada.ro',
    transparencyUrl: 'https://ucmr-ada.ro',
    proxyRules: {
      maxMembersPerHolder: 1,
      hasMemberCap: true,
      holderEligibility: 'doar un alt membru UCMR-ADA',
      form: 'procură autentificată de notar, depusă în original la sediu',
      deadline: 'cu cel puțin 2 zile înainte de adunare',
      note: 'Statut UCMR-ADA 2025, art. 7.1.11 (2)–(3): un membru poate împuternici un singur alt membru, iar mandatarul poate reprezenta un singur membru. Procura notarială se depune în original cu 2 zile înainte.',
      source: {
        url: 'https://ucmr-ada.ro/wp-content/uploads/2026/01/STATUT-UCMR-ADA-19.09.2025.pdf',
        page: 22,
        section: '7.1.11 (2)–(3)',
      },
      status: 'confirmed',
    },
    sortOrder: 2,
  },
  {
    id: 'credidam',
    name: 'CREDIDAM',
    fullName: 'Centrul Român pentru Administrarea Drepturilor Artiștilor Interpreți',
    rightsType: 'performers',
    collects: 'Drepturi conexe pentru artiștii interpreți și executanți.',
    represents: 'Muzicieni, soliști vocali și alți interpreți.',
    websiteUrl: 'https://credidam.ro',
    statuteUrl: 'https://credidam.ro',
    transparencyUrl: 'https://credidam.ro',
    proxyRules: {
      maxMembersPerHolder: null,
      hasMemberCap: false,
      holderEligibility: 'orice altă persoană sau entitate, fără conflict de interese',
      form: 'împuternicire în formă autentică, înregistrată la sediul CREDIDAM',
      deadline: 'cu cel puțin 25 de zile înainte de adunare',
      note: 'Statut CREDIDAM 2019, art. 12 pct. I alin. (7): nu prevede un număr maxim de membri pe mandatar. Împuternicirea este autentică și se înregistrează la sediu cu 25 de zile înainte.',
      source: {
        url: 'http://credidam.ro/wp/wp-content/uploads/2019/03/STATUT-2019.02.13.pdf',
        page: 12,
        section: 'art. 12 pct. I alin. (7)',
      },
      status: 'confirmed',
    },
    sortOrder: 3,
  },
];

const agenda = [
  {
    id: 'upfr-yt-single-source',
    order: 1,
    title: 'YouTube devine singura sursă digitală luată în calcul',
    short: 'Politica prevede că, pentru repartizare, singura sursă digitală luată în calcul este YouTube.',
    long:
      'Politica prevede că, atunci când repartizarea folosește informații din mediul digital, singura sursă luată în calcul este YouTube. ' +
      'Utilizările de pe alte platforme nu intră în calcul prin această politică. ' +
      'Indicatorul digital este un punctaj construit din veniturile nete și din numărul de vizualizări ale fonogramei pe YouTube.',
    performer:
      'Politica numără doar utilizările de pe YouTube. Ascultările de pe alte platforme nu intră în acest calcul.',
    songwriter:
      'Politica UPFR privește drepturile conexe ale producătorilor de fonograme, nu drepturile de autor. Pentru drepturile de autor se aplică regulile societății de autori din care faci parte.',
    producer:
      'Din mediul digital, UPFR ia în calcul doar raportările din YouTube. Alte platforme nu sunt o sursă digitală acceptată de politică.',
    citations: [{
      page: 11,
      quote: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
      section: '3.5.2',
    }],
  },
  {
    id: 'upfr-yt-reporting',
    order: 2,
    title: 'Producătorii raportează trimestrial venituri și vizualizări',
    short: 'Fiecare producător raportează trimestrial veniturile nete și vizualizările din YouTube, în 45 de zile de la încheierea trimestrului.',
    long:
      'Politica prevede că fiecare producător raportează trimestrial, în format tabelar, veniturile nete și vizualizările din YouTube. ' +
      'Raportul conține cel puțin titlul, interpretul sau artistul, codul ISRC, venitul net în RON și numărul de vizualizări. ' +
      'Termenul este de 45 de zile de la încheierea trimestrului. ' +
      'Raportul este însoțit de o declarație pe propria răspundere și este supus auditului.',
    performer:
      'Numele interpretului sau al artistului este una dintre informațiile cerute în raport, alături de titlu și de codul ISRC.',
    songwriter:
      'Raportul YouTube este întocmit de producătorul fonogramei, pentru drepturile conexe. Nu este un raport de drepturi de autor.',
    producer:
      'Ai 45 de zile de la încheierea fiecărui trimestru ca să trimiți raportul, cu declarația pe propria răspundere. Rapoartele fără informațiile cerute nu sunt luate în considerare la repartiție, iar raportul poate fi auditat.',
    citations: [{
      page: 12,
      quote: 'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.',
      section: '3.5.13',
    }, {
      page: 12,
      quote: 'Rapoartele sunt supuse auditului.',
      section: '3.5.15',
    }, {
      page: 13,
      quote: 'nu vor fi luate în considerare în realizarea distribuției',
      section: '4.1.1 ii',
    }],
  },
  {
    id: 'upfr-private-copy-share',
    order: 3,
    title: '57,13% din copia privată urmează influența YouTube',
    short: 'Din suma colectată pentru copia privată (fonograme), 57,13% se repartizează după ascultările de pe YouTube. Restul se repartizează după radio și TV.',
    long:
      'Pentru copia privată a fonogramelor, politica împarte suma în trei părți: 20,04% după durata difuzărilor la radio, 22,83% după durata difuzărilor la TV și 57,13% după influența ascultărilor de pe YouTube. ' +
      'Părțile pentru radio și TV sunt ponderate cu audiența măsurată. ' +
      'YouTube are astfel cea mai mare pondere dintre cele trei surse.',
    performer:
      'La copia privată, ponderea YouTube (57,13%) este mai mare decât cea a radioului (20,04%) și a TV (22,83%). Ascultările de pe alte platforme nu intră în calcul.',
    songwriter:
      'Procentele privesc remunerația pentru fonograme repartizată de UPFR, adică drepturile conexe ale producătorilor. Ele nu descriu drepturile de autor.',
    producer:
      'Partea YouTube din copia privată se calculează din rapoartele trimestriale transmise de producători. Părțile pentru radio și TV se calculează din playlisturi.',
    citations: [{
      page: 13,
      quote: '57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
      section: '4.1.1 c',
    }],
  },
];

export const agendaSeed = agenda;

const chunks = [
  {
    id: 'chunk-upfr-11-youtube',
    page: 11,
    section: '3.5.2 Surse digitale',
    text:
      '3.5.1. În cazul remunerațiilor colectate din utilizarea fonogramelor comunicate public, comunicate public pe internet, reproducerea acestora, precum și din remunerațiile compensatorii aferente copiei private pentru fonograme si videograme, UPFR utilizează și informații din mediul digital în distribuție. ' +
      '3.5.2. Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
  },
  {
    id: 'chunk-upfr-12-reporting',
    page: 12,
    section: '3.5.5–3.5.15 Raportare YouTube',
    text:
      '3.5.5. Fiecare producător va raporta trimestrial, în format tabelar, veniturile nete și vizualizările obținute din sursa YouTube. ' +
      '3.5.7. În cazul rapoartelor din sursa digitală YouTube, acestea vor conține cel puțin informații conform tabelului: Titlul, Nume Interpret/Artist, Cod ISRC, Venit Net (în RON), Număr vizualizări. ' +
      '3.5.13. Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului. ' +
      '3.5.14. Aceste rapoarte trebuie sa fie însoțite și de o declarație pe proprie răspundere, care atestă veridicitatea informațiilor transmise. ' +
      '3.5.15. Rapoartele sunt supuse auditului.',
  },
  {
    id: 'chunk-upfr-12-scope',
    page: 12,
    section: '3.5.6–3.5.10 Ce intră în raport',
    text:
      '3.5.6. Veniturile raportate de la punctul 3.5.5. sunt sumele nete generate din utilizarea fonogramelor de pe teritoriul României; din aceste venituri se exclud avansurile și garanțiile minime pe care producătorul le are în raport cu platformele digitale. ' +
      '3.5.10. În cazul rapoartelor din sursa digitală YouTube, acestea nu vor conține informații care se referă la conținut de tip shorts, vlog, interviu, podcast, reclame, concursuri, înregistrări din turnee și concerte precum și orice alt tip de conținut care nu se referă la fonograme.',
  },
  {
    id: 'chunk-upfr-13-copy-private',
    page: 13,
    section: '4.1.1 Copie privată',
    text:
      'Remunerațiile colectate pentru sursa copie privată se repartizează conform prevederilor statutare în baza informațiilor disponibile la data repartiției, astfel: ' +
      'a) 20,04% se repartizează proporțional cu durata fonogramelor identificate din playlisturile radio prevăzute la punctul 5.2.2., ponderată cu audiența măsurată; ' +
      'b) 22,83% se repartizează proporțional cu durata fonogramelor identificate din playlisturile tv prevăzute la punctul 5.2.3., ponderată cu audiența măsurată; ' +
      'c) 57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
  },
  {
    id: 'chunk-upfr-13-common-provisions',
    page: 13,
    section: '4.1.1 Dispoziții comune',
    text:
      'ii) Rapoartele din sursa YouTube, care nu vor conține informații despre artist, titlu, cod ISRC, venituri și vizualizări conform indicațiilor de la punctul 3.5, nu vor fi luate în considerare în realizarea distribuției.',
  },
  {
    id: 'chunk-upfr-7-principles',
    page: 7,
    section: '3.1 Principii de repartizare',
    text:
      '3.1.1. Repartizarea remunerațiilor se realizează de către UPFR, potrivit regulilor stabilite în Statutul UPFR, iar modalitatea de calcul și stabilire a sumelor ce urmează să fie repartizate sunt aprobate de către membrii UPFR prin prezentul document. ' +
      'a) Remunerațiile colectate de UPFR se repartizează titularilor de drepturi, proporțional cu utilizarea reală a fonogramelor/videogramelor, cu excepția cazurilor în care repartizarea proporțională cu utilizarea reală a fonogramelor/videogramelor nu este posibilă.',
  },
  {
    id: 'chunk-upfr-12-unclaimed',
    page: 12,
    section: '3.6 Sume nerevendicate',
    text:
      '3.6.1. Sumele nerevendicate rezultate în urma repartiției vor fi păstrate o perioadă de maxim 3 ani de la data notificării, în conturi analitice distincte UPFR, urmând a fi distribuite pe măsura revendicării lor ori, după trecerea acestei perioade, potrivit Statutului UPFR.',
  },
];

export const chunkSeed = chunks;

export const sampleAssemblyTitle = 'Adunarea Generală a Membrilor UPFR (demonstrativă)';
export const sampleAssemblyPlace = 'Loc demonstrativ (București) · de confirmat din convocatorul oficial';
// Placeholder threshold for the demo proposal only; the real one comes from the UPFR statute.
export const sampleProposalThreshold = 20;
export const sampleProposalThresholdNote =
  'Prag demonstrativ ales pentru exemplu. Pragul real din statutul UPFR este de confirmat.';

export function sampleAssemblyDates(from = new Date()) {
  const day = 86_400_000;
  const date = new Date(from.getTime() + 90 * day);
  date.setUTCHours(7, 0, 0, 0);
  return {
    date: date.toISOString(),
    proxyDeadline: new Date(date.getTime() - 7 * day).toISOString(),
    proposalDeadline: new Date(date.getTime() - 28 * day).toISOString(),
  };
}

// EDI-64/65 demo: a clearly labelled *past* sample assembly. The feedback card
// only appears for `past`/`today`, so without this row the member form and the
// admin feedback screen would have nothing to show. Its agenda copies the
// already verified UPFR items verbatim (same citations), and its dates never
// move, so re-seeding stays idempotent.
export const pastSampleAssemblyId = 'upfr-aga-past-demo';
export const pastSampleAssemblyTitle =
  'Adunarea Generală a Membrilor UPFR (demonstrativă, încheiată)';
export const pastSampleAssemblyPlace =
  'Loc demonstrativ (București) · eșantion trecut pentru feedback';
export const pastSampleAssemblyDates = {
  date: '2026-06-18T07:00:00.000Z',
  proxyDeadline: '2026-06-11T07:00:00.000Z',
  proposalDeadline: '2026-05-21T07:00:00.000Z',
} as const;

// Same content and citations as the approved upcoming items. Only the row ids
// and the assembly differ, so no quote is invented for the demo.
export const pastAgendaSeed = agenda.map(item => ({
  ...item,
  id: `past-${item.id}`,
}));

// Feedback attached to the past sample assembly. The authors are the existing
// anonymous demo members, never real people. Every free-text field is prefixed
// so the admin screen cannot mistake it for a real response; only one row
// opts in to a display name, and that name is "Membru demo 1".
export const pastSampleFeedbackSeeds = [
  {
    id: 'past-demo-feedback-01',
    memberId: 'demo-member-01',
    rating: 5,
    helped: 'Rezumatul scurt al fiecărui punct',
    blocker: 'niciunul',
    blocked: null,
    comment: 'Eșantion demonstrativ: agenda pe trei puncte a fost ușor de urmărit.',
    shareName: true,
    submittedAt: '2026-06-19T09:00:00.000Z',
  },
  {
    id: 'past-demo-feedback-02',
    memberId: 'demo-member-02',
    rating: 4,
    helped: 'Ghidul tipărit',
    blocker: 'timp',
    blocked: 'Nu am apucat să citesc tot înainte de adunare.',
    comment: 'Eșantion demonstrativ: aș vrea rezumatele mai devreme.',
    shareName: false,
    submittedAt: '2026-06-19T10:00:00.000Z',
  },
  {
    id: 'past-demo-feedback-03',
    memberId: 'demo-member-03',
    rating: 4,
    helped: 'Citatele din politică',
    blocker: 'timp',
    blocked: 'Agenda a fost lungă pentru timpul disponibil.',
    comment: 'Eșantion demonstrativ: citatele m-au ajutat să verific textul.',
    shareName: false,
    submittedAt: '2026-06-19T11:00:00.000Z',
  },
  {
    id: 'past-demo-feedback-04',
    memberId: 'demo-member-04',
    rating: 3,
    helped: null,
    blocker: 'timp',
    blocked: 'Am deschis pagina abia după adunare.',
    comment: 'Eșantion demonstrativ: conținut clar, dar timpul a fost scurt.',
    shareName: false,
    submittedAt: '2026-06-20T08:00:00.000Z',
  },
  {
    id: 'past-demo-feedback-05',
    memberId: 'demo-member-05',
    rating: 5,
    helped: 'Procura pregătită în Quorum',
    blocker: 'niciunul',
    blocked: null,
    comment: 'Eșantion demonstrativ: procura a fost simplu de pregătit.',
    shareName: false,
    submittedAt: '2026-06-20T09:00:00.000Z',
  },
  {
    id: 'past-demo-feedback-06',
    memberId: 'demo-member-06',
    rating: 2,
    helped: null,
    blocker: 'agenda',
    blocked: 'Rezumatele erau prea generale.',
    comment: 'Eșantion demonstrativ: aș vrea mai mult detaliu pe fiecare punct.',
    shareName: false,
    submittedAt: '2026-06-20T10:00:00.000Z',
  },
] as const;

export async function seedDatabase(db: Database) {

  const now = new Date().toISOString();

  for (const society of societySeeds) {
    await db.query(
      `INSERT INTO society (
        id, name, full_name, country, rights_type, collects, represents,
        website_url, statute_url, policy_url, transparency_url, proxy_rules, sort_order
      ) VALUES ($1,$2,$3,'RO',$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (id) DO UPDATE SET proxy_rules = EXCLUDED.proxy_rules`,
      [
        society.id,
        society.name,
        society.fullName,
        society.rightsType,
        society.collects,
        society.represents,
        society.websiteUrl,
        society.statuteUrl ?? null,
        society.policyUrl ?? null,
        society.transparencyUrl ?? null,
        JSON.stringify(society.proxyRules),
        society.sortOrder,
      ],
    );
  }

  await db.query(
    `INSERT INTO document (id, society_id, title, type, source_url, file_path, published_at, sha256)
     VALUES ('upfr-policy-2026', 'upfr', 'Politica Generală de Repartiție 2026', 'distribution_policy', $1, $2, '2026-05-02', $3)
     ON CONFLICT (id) DO NOTHING`,
    [upfrPolicyUrl, policyPath, policySha256],
  );

  for (const source of societyDocumentSources) {
    await db.query(
      `INSERT INTO document (id, society_id, title, type, source_url, file_path, published_at, sha256)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        source.documentId,
        source.societyId,
        source.title,
        source.type,
        source.sourceUrl,
        source.filePath,
        source.publishedAt,
        source.sha256,
      ],
    );
  }

  // The hand-written chunks are only a fallback for a fresh database. Once
  // `bun run ingest:upfr` has indexed the real PDF, they must not come back.
  const ingested = await db.query<{total: number}>(
    `SELECT count(*)::int AS total FROM chunk WHERE document_id = 'upfr-policy-2026' AND id LIKE 'upfr-policy-2026-p%'`,
  );
  if ((ingested[0]?.total ?? 0) === 0) {
    for (const chunk of chunks) {
      await db.query(
        `INSERT INTO chunk (id, document_id, page, section, text)
         VALUES ($1, 'upfr-policy-2026', $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [chunk.id, chunk.page, chunk.section, chunk.text],
      );
    }
  }

  // Same fallback rule for the two public statutes: after `ingest:societies`
  // has written the real chunks they are authoritative and must not be re-added.
  for (const source of societyDocumentSources) {
    const indexed = await db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM chunk
       WHERE document_id = $1 AND id LIKE $2`,
      [source.documentId, `${source.documentId}-p%`],
    );
    if ((indexed[0]?.total ?? 0) > 0) continue;
    for (const chunk of societyDocumentChunks(source)) {
      await db.query(
        `INSERT INTO chunk (id, document_id, page, section, text)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [chunk.id, source.documentId, chunk.page, chunk.section, chunk.text],
      );
    }
  }

  // Sample dates are computed from the moment of the first seed, so the demo
  // assembly is always upcoming. Existing databases keep their dates until the
  // proxy deadline has passed (see the guarded refresh below).
  const sample = sampleAssemblyDates();
  await db.query(
    `INSERT INTO assembly (
      id, society_id, title, date, place, proxy_deadline, proposal_deadline, status, is_sample, source_url
    ) VALUES (
      'upfr-aga-2026', 'upfr', $2, $3, $4, $5, $6, 'upcoming', true, $1
    ) ON CONFLICT (id) DO NOTHING`,
    [upfrPolicyUrl, sampleAssemblyTitle, sample.date, sampleAssemblyPlace, sample.proxyDeadline, sample.proposalDeadline],
  );
  // Label databases seeded before the title said "demonstrativă".
  await db.query(
    `UPDATE assembly SET title = $1, place = $2
     WHERE id = 'upfr-aga-2026' AND is_sample AND title = 'Adunarea Generală a Membrilor UPFR'`,
    [sampleAssemblyTitle, sampleAssemblyPlace],
  );
  // Never let the demo assembly slide into the past on a long-lived database.
  await db.query(
    `UPDATE assembly SET date = $2, proxy_deadline = $3, proposal_deadline = $4, status = 'upcoming'
     WHERE id = $1 AND is_sample AND (proxy_deadline IS NULL OR proxy_deadline < now())`,
    ['upfr-aga-2026', sample.date, sample.proxyDeadline, sample.proposalDeadline],
  );

  for (const assembly of societyAssemblies) {
    await db.query(
      `INSERT INTO assembly (
        id, society_id, title, date, place, proxy_deadline, proposal_deadline, status, is_sample, source_url
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'upcoming', true, $8)
      ON CONFLICT (id) DO NOTHING`,
      [
        assembly.id,
        assembly.societyId,
        assembly.title,
        sample.date,
        assembly.place,
        sample.proxyDeadline,
        sample.proposalDeadline,
        assembly.sourceUrl,
      ],
    );
    // Keep the sample assembly upcoming on a long-lived database, like UPFR.
    await db.query(
      `UPDATE assembly SET date = $2, proxy_deadline = $3, proposal_deadline = $4, status = 'upcoming'
       WHERE id = $1 AND is_sample AND (proxy_deadline IS NULL OR proxy_deadline < now())`,
      [assembly.id, sample.date, sample.proxyDeadline, sample.proposalDeadline],
    );
  }

  for (const item of agenda) {
    await db.query(
      `INSERT INTO agenda_item (
        id, assembly_id, order_index, title, source_document_id,
        summary_short, summary_long, impact_performer, impact_songwriter, impact_producer,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ($1, 'upfr-aga-2026', $2, $3, 'upfr-policy-2026', $4, $5, $6, $7, $8, $9, 'approved', 'Echipa Quorum', $10)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, summary_short = EXCLUDED.summary_short, summary_long = EXCLUDED.summary_long,
        impact_performer = EXCLUDED.impact_performer, impact_songwriter = EXCLUDED.impact_songwriter,
        impact_producer = EXCLUDED.impact_producer, citations = EXCLUDED.citations
      WHERE agenda_item.status = 'approved' AND agenda_item.reviewed_by = 'Echipa Quorum'`,
      [
        item.id,
        item.order,
        item.title,
        item.short,
        item.long,
        item.performer,
        item.songwriter,
        item.producer,
        JSON.stringify(item.citations),
        now,
      ],
    );
  }

  for (const item of societyAgenda) {
    await db.query(
      `INSERT INTO agenda_item (
        id, assembly_id, order_index, title, source_document_id,
        summary_short, summary_long, impact_performer, impact_songwriter, impact_producer,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'approved',
        'Echipa Quorum (demonstrativ)', $12)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, summary_short = EXCLUDED.summary_short, summary_long = EXCLUDED.summary_long,
        impact_performer = EXCLUDED.impact_performer, impact_songwriter = EXCLUDED.impact_songwriter,
        impact_producer = EXCLUDED.impact_producer, citations = EXCLUDED.citations
      WHERE agenda_item.status = 'approved'
        AND agenda_item.reviewed_by = 'Echipa Quorum (demonstrativ)'`,
      [
        item.id,
        item.assemblyId,
        item.order,
        item.title,
        item.documentId,
        item.short,
        item.long,
        item.performer,
        item.songwriter,
        item.producer,
        JSON.stringify(item.citations),
        now,
      ],
    );
  }

  // Past sample assembly: fixed dates, labelled as a demo, and only inserted
  // once. Its agenda is a verbatim copy of the verified UPFR items above.
  const past = pastSampleAssemblyDates;
  await db.query(
    `INSERT INTO assembly (
      id, society_id, title, date, place, proxy_deadline, proposal_deadline, status, is_sample, source_url
    ) VALUES (
      $1, 'upfr', $2, $3, $4, $5, $6, 'past', true, $7
    ) ON CONFLICT (id) DO NOTHING`,
    [
      pastSampleAssemblyId,
      pastSampleAssemblyTitle,
      past.date,
      pastSampleAssemblyPlace,
      past.proxyDeadline,
      past.proposalDeadline,
      upfrPolicyUrl,
    ],
  );
  for (const item of pastAgendaSeed) {
    await db.query(
      `INSERT INTO agenda_item (
        id, assembly_id, order_index, title, source_document_id,
        summary_short, summary_long, impact_performer, impact_songwriter, impact_producer,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ($1, $2, $3, $4, 'upfr-policy-2026', $5, $6, $7, $8, $9, $10, 'approved', 'Echipa Quorum', $11)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, summary_short = EXCLUDED.summary_short, summary_long = EXCLUDED.summary_long,
        impact_performer = EXCLUDED.impact_performer, impact_songwriter = EXCLUDED.impact_songwriter,
        impact_producer = EXCLUDED.impact_producer, citations = EXCLUDED.citations
      WHERE agenda_item.status = 'approved' AND agenda_item.reviewed_by = 'Echipa Quorum'`,
      [
        item.id,
        pastSampleAssemblyId,
        item.order,
        item.title,
        item.short,
        item.long,
        item.performer,
        item.songwriter,
        item.producer,
        JSON.stringify(item.citations),
        now,
      ],
    );
  }

  await db.query(
    `INSERT INTO member (id, name, language, consent_at, created_at)
     VALUES ('demo-proposer', 'Echipa Quorum (demonstrativ)', 'ro', $1, $1)
     ON CONFLICT (id) DO NOTHING`,
    [now],
  );

  await db.query(
    `INSERT INTO proposal (
      id, society_id, title, summary, rationale, sources, status, proposer_id,
      threshold, threshold_note, is_sample
    ) VALUES (
      'youtube-monitoring', 'upfr',
      'Adoptă monitorizarea independentă pe YouTube',
      'Cerem o verificare independentă a utilizărilor YouTube care nu apar în rapoartele trimestriale.',
      'Politica UPFR folosește veniturile nete și vizualizările YouTube raportate de producători. Dacă o parte din utilizări lipsește din raport, suma împărțită nu reflectă ascultările reale. O verificare independentă ar face diferența vizibilă înainte de împărțire.',
      $1, 'open', 'demo-proposer', $2, $3, true
    ) ON CONFLICT (id) DO NOTHING`,
    [
      JSON.stringify([{label: 'Politica Generală de Repartiție 2026', url: upfrPolicyUrl}]),
      sampleProposalThreshold,
      sampleProposalThresholdNote,
    ],
  );
  // Databases seeded earlier had no threshold and no named proposer.
  await db.query(
    `UPDATE proposal SET threshold = $1, threshold_note = $2
     WHERE id = 'youtube-monitoring' AND is_sample AND threshold IS NULL`,
    [sampleProposalThreshold, sampleProposalThresholdNote],
  );
  await db.query(
    `UPDATE proposal SET proposer_id = 'demo-proposer'
     WHERE id = 'youtube-monitoring' AND is_sample AND proposer_id IS NULL`,
  );
  // The demo author is the Quorum team itself and is shown with that label, not
  // as an anonymous verified member.
  await db.query(
    `UPDATE proposal SET proposer_public = true
     WHERE id = 'youtube-monitoring' AND is_sample`,
  );

  // Demo backers so the live counter has a believable starting point. These are
  // sample rows; they cannot sign in and no personal data is attached.
  for (let index = 1; index <= 12; index += 1) {
    const suffix = String(index).padStart(2, '0');
    await db.query(
      `INSERT INTO member (id, name, language, consent_at, created_at)
       VALUES ($1, $2, 'ro', $3, $3)
       ON CONFLICT (id) DO NOTHING`,
      [`demo-member-${suffix}`, `Membru demo ${index}`, now],
    );
    await db.query(
      `INSERT INTO membership (member_id, society_id, status, created_at)
       VALUES ($1, 'upfr', 'claimed', $2)
       ON CONFLICT (member_id, society_id) DO NOTHING`,
      [`demo-member-${suffix}`, now],
    );
    if (index <= 8) {
      await db.query(
        `INSERT INTO backing (proposal_id, member_id, named, created_at)
         VALUES ('youtube-monitoring', $1, false, $2)
         ON CONFLICT (proposal_id, member_id) DO NOTHING`,
        [`demo-member-${suffix}`, now],
      );
    }
  }

  // Demo vote intentions keep the anonymous counters readable while still
  // exercising small-count suppression on the less popular options.
  const demoVotes: Array<{agendaItemId: string; for: number[]; against: number[]; abstain: number[]}> = [
    {agendaItemId: 'upfr-yt-single-source', for: [1, 2, 3, 4, 5], against: [6, 7, 8], abstain: [9, 10]},
    {agendaItemId: 'upfr-yt-reporting', for: [1, 2, 3, 4], against: [5, 6, 7], abstain: [8, 9, 10]},
    {agendaItemId: 'upfr-private-copy-share', for: [1, 2, 3, 4, 5, 6], against: [7, 8], abstain: [9, 10, 11]},
  ];
  for (const item of demoVotes) {
    const choices: Array<[string, number[]]> = [
      ['for', item.for],
      ['against', item.against],
      ['abstain', item.abstain],
    ];
    for (const [choice, indexes] of choices) {
      for (const index of indexes) {
        const suffix = String(index).padStart(2, '0');
        await db.query(`
          INSERT INTO vote_intention (member_id, agenda_item_id, choice, updated_at)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (member_id, agenda_item_id) DO NOTHING
        `, [`demo-member-${suffix}`, item.agendaItemId, choice, now]);
      }
    }
  }

  // Feedback for the past sample assembly, so `/admin/feedback` and the
  // "Cum a fost?" card have something to show offline. Authors are the demo
  // members already created above; no member row is added or named after a real
  // person. `ON CONFLICT` keeps a second seed run byte-for-byte idempotent.
  for (const feedback of pastSampleFeedbackSeeds) {
    await db.query(`
      INSERT INTO assembly_feedback (
        id, assembly_id, member_id, rating, helped, blocker, blocked, comment,
        share_name, submitted_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
      ON CONFLICT (member_id, assembly_id) DO NOTHING
    `, [
      feedback.id,
      pastSampleAssemblyId,
      feedback.memberId,
      feedback.rating,
      feedback.helped,
      feedback.blocker,
      feedback.blocked,
      feedback.comment,
      feedback.shareName,
      feedback.submittedAt,
    ]);
  }
}
