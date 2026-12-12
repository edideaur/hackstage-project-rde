import type {Database} from './db';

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

const societies: SocietySeed[] = [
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
      note: 'Un mandatar poate reprezenta cel mult 2 membri. Formularul și termenul se confirmă din statut și convocator.',
      status: 'working-assumption',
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
      maxMembersPerHolder: null,
      note: 'Regulile de procură se confirmă din statut înainte de beta.',
      status: 'unconfirmed',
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
      note: 'Regulile de procură nu au fost încă verificate.',
      status: 'unconfirmed',
    },
    sortOrder: 3,
  },
];

const agenda = [
  {
    id: 'upfr-yt-single-source',
    order: 1,
    title: 'YouTube devine singura sursă digitală luată în calcul',
    short: 'Politica limitează sursele digitale folosite la repartizare exclusiv la YouTube.',
    long:
      'Documentul spune că, atunci când repartizarea folosește indicatori din mediul digital, sursele luate în calcul se limitează la YouTube. ' +
      'Asta înseamnă că utilizările de pe alte platforme nu intră în calcul prin această politică, chiar dacă publicul le ascultă acolo. ' +
      'Pentru membri, punctul contează pentru că stabilește ce date ajung în formula de repartiție și ce date rămân în afara ei.',
    performer:
      'Dacă piesa ta se ascultă mult pe platforme care nu sunt YouTube, acele ascultări nu sunt luate în calcul aici. Merită să întrebi cum sunt acoperite.',
    songwriter:
      'Ca autor, depinzi de datele producătorului pentru partea conexă. Dacă producătorul raportează doar YouTube, o parte din utilizări poate lipsi din bază.',
    producer:
      'Raportarea ta digitală trebuie să fie pe YouTube. Alte platforme nu sunt o sursă acceptată în această politică.',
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
    short: 'Raportul YouTube se depune în 45 de zile de la încheierea trimestrului, cu declarație pe propria răspundere.',
    long:
      'Politica cere fiecărui producător să raporteze trimestrial, în format tabelar, veniturile nete și vizualizările din YouTube. ' +
      'Raportul trebuie să conțină titlul, interpretul, codul ISRC, venitul net în RON și numărul de vizualizări. ' +
      'Termenul este de 45 de zile de la încheierea trimestrului, iar raportul este însoțit de o declarație pe propria răspundere și poate fi auditat.',
    performer:
      'Dacă interpretul nu apare corect în raport, identificarea piesei poate eșua. Verifică numele și codul ISRC cu producătorul.',
    songwriter:
      'Veniturile nete raportate influențează baza din care se calculează drepturile conexe. Întreabă ce ajunge în raport pentru piesele tale.',
    producer:
      'Ai un termen de 45 de zile după fiecare trimestru. Un raport incomplet sau lipsa declarației poate scoate fonogramele din calcul.',
    citations: [{
      page: 12,
      quote: 'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.',
      section: '3.5.13',
    }, {
      page: 12,
      quote: 'Rapoartele sunt supuse auditului.',
      section: '3.5.15',
    }],
  },
  {
    id: 'upfr-private-copy-share',
    order: 3,
    title: '57,13% din copia privată urmează influența YouTube',
    short: 'Peste jumătate din suma pentru copie privată se împarte după punctajul YouTube, nu doar după radio și TV.',
    long:
      'Pentru sursa copie privată, politica împarte sumele în trei părți: radio, TV și YouTube. ' +
      'Partea de 57,13% se repartizează conform influenței ascultării fonogramelor din YouTube. ' +
      'Restul se împarte după durata din playlisturile radio și TV, ponderată cu audiența măsurată. ' +
      'Pentru un artist ale cărui piese se ascultă mult online și puțin la radio, ponderea poate schimba semnificativ suma primită.',
    performer:
      'Dacă publicul tău este online, ponderea YouTube poate conta mai mult decât difuzările radio. Verifică dacă piesa este raportată corect.',
    songwriter:
      'Partea de copie privată se împarte după criterii diferite de radio și TV. Merită să înțelegi care parte te afectează.',
    producer:
      'Cea mai mare parte a copiei private depinde de raportarea YouTube. Datele trimise trimestrial contează direct.',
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

export async function seedDatabase(db: Database) {

  const now = new Date().toISOString();

  for (const society of societies) {
    await db.query(
      `INSERT INTO society (
        id, name, full_name, country, rights_type, collects, represents,
        website_url, statute_url, policy_url, transparency_url, proxy_rules, sort_order
      ) VALUES ($1,$2,$3,'RO',$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (id) DO NOTHING`,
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

  await db.query(
    `INSERT INTO assembly (
      id, society_id, title, date, place, proxy_deadline, proposal_deadline, status, is_sample, source_url
    ) VALUES (
      'upfr-aga-2026', 'upfr', 'Adunarea Generală a Membrilor UPFR',
      '2027-03-20T10:00:00+02:00', 'București · locația urmează să fie confirmată',
      '2027-03-13T23:59:59+02:00', '2027-02-20T23:59:59+02:00', 'upcoming', true, $1
    ) ON CONFLICT (id) DO NOTHING`,
    [upfrPolicyUrl],
  );

  for (const item of agenda) {
    await db.query(
      `INSERT INTO agenda_item (
        id, assembly_id, order_index, title, source_document_id,
        summary_short, summary_long, impact_performer, impact_songwriter, impact_producer,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ($1, 'upfr-aga-2026', $2, $3, 'upfr-policy-2026', $4, $5, $6, $7, $8, $9, 'approved', 'Echipa Quorum', $10)
      ON CONFLICT (id) DO NOTHING`,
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

  await db.query(
    `INSERT INTO proposal (
      id, society_id, title, summary, rationale, sources, status, proposer_id,
      threshold, threshold_note, is_sample
    ) VALUES (
      'youtube-monitoring', 'upfr',
      'Adoptă monitorizarea independentă pe YouTube',
      'Cerem o verificare independentă a utilizărilor YouTube care nu apar în rapoartele trimestriale.',
      'Politica UPFR folosește veniturile nete și vizualizările YouTube raportate de producători. Dacă o parte din utilizări lipsește din raport, suma împărțită nu reflectă ascultările reale. O verificare independentă ar face diferența vizibilă înainte de împărțire.',
      $1, 'open', NULL, NULL, 'Pragul statutory este de confirmat din statutul UPFR.', true
    ) ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify([{label: 'Politica Generală de Repartiție 2026', url: upfrPolicyUrl}])],
  );

  // Demo backers so the live counter has a believable starting point. These are
  // sample rows; they cannot sign in and no personal data is attached.
  for (let index = 1; index <= 12; index += 1) {
    const suffix = String(index).padStart(2, '0');
    await db.query(
      `INSERT INTO member (id, phone, name, language, consent_at, created_at)
       VALUES ($1, $2, $3, 'ro', $4, $4)
       ON CONFLICT (id) DO NOTHING`,
      [`demo-member-${suffix}`, `+407000000${suffix}`, `Membru demo ${index}`, now],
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
}
