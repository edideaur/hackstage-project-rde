// Per-society proxy layouts, expressed as data. The renderer in proxy-pdf.ts
// knows how to draw each block kind; nothing here draws anything.
//
// These are NOT the societies' official forms. Every template below sets
// `isOfficialTemplate: false`, which puts a "Model orientativ" footer on every
// page. To adopt an official layout, see docs/proxy-pdf.md.

export type TemplateBlock =
  | {kind: 'title'; text: string}
  | {kind: 'subtitle'; text: string}
  | {kind: 'heading'; text: string}
  | {kind: 'facts'; rows: Array<{label: string; value: string}>}
  | {kind: 'paragraph'; text: string}
  | {kind: 'votes'; heading: string}
  | {kind: 'signature'; dateLabel: string; signatureLabel: string}
  | {kind: 'instructions'; heading: string};

export type ProxyTemplate = {
  id: string;
  // Bump on every change to blocks or wording, so a PDF can be traced to a layout.
  templateVersion: string;
  isOfficialTemplate: boolean;
  // Where the official form was obtained and when it was last confirmed. Null until supplied.
  officialSource: {url: string; confirmedOn: string} | null;
  // Footer printed on each page; null only for a confirmed official layout.
  footerNote: string | null;
  blocks: TemplateBlock[];
};

export const unofficialFooterNote = 'Model orientativ, verifică formularul oficial al societății';

// Placeholders: {{memberName}} {{memberNumber}} {{holderName}} {{societyName}}
// {{societyFullName}} {{assemblyTitle}} {{assemblyDate}} {{assemblyPlace}}
// {{proxyDeadline}} {{holderLimitNote}}. A missing value prints as a dotted line to fill by hand.
function orientativeBlocks(opts: {
  title: string;
  capacity: string;
  // Fields the society is expected to ask for. They are printed as blanks for the
  // member to complete; none of them is read from the account.
  societyFields?: Array<{label: string; value: string}>;
}): TemplateBlock[] {
  return [
    {kind: 'title', text: opts.title},
    {kind: 'subtitle', text: '{{societyFullName}} ({{societyName}}) · Model orientativ, nu formularul oficial'},
    {kind: 'heading', text: 'Adunarea generală'},
    {
      kind: 'facts',
      rows: [
        {label: 'Denumire', value: '{{assemblyTitle}}'},
        {label: 'Data', value: '{{assemblyDate}}'},
        {label: 'Locul', value: '{{assemblyPlace}}'},
        {label: 'Termen procuri', value: '{{proxyDeadline}}'},
      ],
    },
    {kind: 'heading', text: 'Mandant (membrul care dă procura)'},
    {
      kind: 'facts',
      rows: [
        {label: 'Nume și prenume', value: '{{memberName}}'},
        {label: 'Nr. membru {{societyName}}', value: '{{memberNumber}}'},
        {label: 'Act de identitate / CNP', value: '{{}}'},
        {label: 'Calitate', value: opts.capacity},
        ...(opts.societyFields ?? []),
      ],
    },
    {kind: 'heading', text: 'Mandatar (persoana care votează în numele tău)'},
    {
      kind: 'facts',
      rows: [
        {label: 'Nume și prenume', value: '{{holderName}}'},
        {label: 'Act de identitate / CNP', value: '{{}}'},
      ],
    },
    {
      kind: 'paragraph',
      text:
        'Subsemnatul/Subsemnata {{memberName}}, în calitate de membru al {{societyName}}, ' +
        'îl/o împuternicesc pe {{holderName}} să mă reprezinte la adunarea generală de mai sus ' +
        'și să voteze în numele meu, potrivit instrucțiunilor de vot de mai jos.',
    },
    {
      kind: 'paragraph',
      text:
        'Obiectul mandatului: toate punctele de pe ordinea de zi afișată mai jos. Pentru punctele ' +
        'fără instrucțiune mandatarul votează potrivit propriei aprecieri. {{holderLimitNote}}',
    },
    {kind: 'votes', heading: 'Instrucțiuni de vot'},
    {kind: 'signature', dateLabel: 'Data', signatureLabel: 'Semnătura mandantului'},
    {kind: 'instructions', heading: 'Ce faci cu această procură'},
  ];
}

const orientative = {
  isOfficialTemplate: false,
  officialSource: null,
  footerNote: unofficialFooterNote,
} as const;

export const proxyTemplates: Record<string, ProxyTemplate> = {
  upfr: {
    id: 'upfr',
    templateVersion: '2026-12-orientativ-2',
    ...orientative,
    blocks: orientativeBlocks({
      title: 'PROCURĂ PENTRU ADUNAREA GENERALĂ',
      capacity: 'Producător de fonograme',
      societyFields: [
        {label: 'Nr. de înregistrare producător', value: '{{}}'},
        {label: 'Fonograme administrate', value: '{{}}'},
      ],
    }),
  },
  'ucmr-ada': {
    id: 'ucmr-ada',
    templateVersion: '2026-12-orientativ-2',
    ...orientative,
    blocks: orientativeBlocks({
      title: 'PROCURĂ PENTRU ADUNAREA GENERALĂ',
      capacity: 'Autor / compozitor / textier',
      societyFields: [
        {label: 'Repertoriu / opere administrate', value: '{{}}'},
        {label: 'Pseudonim / nume de scenă', value: '{{}}'},
      ],
    }),
  },
  credidam: {
    id: 'credidam',
    templateVersion: '2026-12-orientativ-2',
    ...orientative,
    blocks: orientativeBlocks({
      title: 'PROCURĂ SPECIALĂ DE REPREZENTARE',
      capacity: 'Artist interpret sau executant',
      societyFields: [
        {label: 'Categorie artist / instrument', value: '{{}}'},
        {label: 'Înregistrări / interpretări administrate', value: '{{}}'},
      ],
    }),
  },
};

// Used for any society without its own layout, so a new society still gets a usable model.
export const genericProxyTemplate: ProxyTemplate = {
  id: 'generic',
  templateVersion: '2026-12-orientativ-1',
  ...orientative,
  blocks: orientativeBlocks({title: 'PROCURĂ PENTRU ADUNAREA GENERALĂ', capacity: 'Membru'}),
};

export function getProxyTemplate(societyId: string): ProxyTemplate {
  return proxyTemplates[societyId] ?? genericProxyTemplate;
}
