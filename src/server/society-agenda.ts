// Sample agenda derived from the public statutes. There is no official 2026
// convocation for UCMR-ADA or CREDIDAM in the repository, so every assembly and
// every item is labelled "demonstrativ" and no item claims to be a convocation.
// The items describe sections that a general assembly would plausibly discuss.

import {societyDocumentById} from './society-documents';

export type SocietyCitation = {page: number; quote: string; section?: string};

export type SocietyAgendaItem = {
  id: string;
  assemblyId: string;
  societyId: string;
  documentId: string;
  order: number;
  title: string;
  short: string;
  long: string;
  performer: string;
  songwriter: string;
  producer: string;
  citations: SocietyCitation[];
};

export type SocietyAssembly = {
  id: string;
  societyId: string;
  title: string;
  place: string;
  sourceUrl: string;
};

export const societyAssemblyPlace = 'Loc demonstrativ (București) · de confirmat din convocatorul oficial';

function documentUrl(documentId: string) {
  const document = societyDocumentById(documentId);
  if (!document) throw new Error(`Missing document ${documentId}`);
  return document.sourceUrl;
}

export const societyAssemblies: SocietyAssembly[] = [
  {
    id: 'ucmr-ada-aga-2026',
    societyId: 'ucmr-ada',
    title: 'Adunarea Generală a Membrilor UCMR-ADA (demonstrativă)',
    place: societyAssemblyPlace,
    sourceUrl: documentUrl('ucmr-statut-2025'),
  },
  {
    id: 'credidam-aga-2026',
    societyId: 'credidam',
    title: 'Adunarea Generală a Membrilor CREDIDAM (demonstrativă)',
    place: societyAssemblyPlace,
    sourceUrl: documentUrl('credidam-statut-2019'),
  },
];

export const societyAgenda: SocietyAgendaItem[] = [
  {
    id: 'ucmr-distribution-rules',
    assemblyId: 'ucmr-ada-aga-2026',
    societyId: 'ucmr-ada',
    documentId: 'ucmr-statut-2025',
    order: 1,
    title: 'Regulile de repartizare se aprobă prin vot în Adunarea Generală',
    short: 'Statutul prevede că metodele de repartizare a remunerațiilor se stabilesc în Adunarea Generală, prin vot.',
    long:
      'Statutul UCMR-ADA prevede că metodele de repartizare a remunerațiilor se stabilesc în Adunarea Generală a membrilor, prin vot. ' +
      'Regulile specifice de repartizare sunt cuprinse în Regulamentul care constituie anexă la statut. ' +
      'Consiliul Director elaborează regulile de repartizare care sunt supuse votului Adunării Generale. ' +
      'Punct demonstrativ, derivat din Statutul UCMR-ADA (2025), art. 6.3.2 alin. (2) și art. 7.2.3 lit. d); nu este o convocare oficială.',
    performer:
      'UCMR-ADA reprezintă autorii de opere muzicale. Regula de repartizare descrisă aici nu stabilește drepturi pentru interpreți.',
    songwriter:
      'Ca autor, regulile de repartizare care ți se aplică sunt cele aprobate în Adunarea Generală și cuprinse în Regulamentul anexă.',
    producer:
      'UCMR-ADA nu reprezintă producătorii de fonograme; regulile ei de repartizare privesc drepturile de autor.',
    citations: [
      {page: 17, quote: 'Metodele de repartizare a remunerațiilor se stabilesc în cadrul Adunării Generale', section: 'Art. 6.3.2 alin. (2)'},
      {page: 22, quote: 'să elaboreze Regulile de Repartiție ce urmează a fi supuse votului Adunării Generale', section: 'Art. 7.2.3 lit. d)'},
    ],
  },
  {
    id: 'ucmr-quarterly-distribution',
    assemblyId: 'ucmr-ada-aga-2026',
    societyId: 'ucmr-ada',
    documentId: 'ucmr-statut-2025',
    order: 2,
    title: 'Repartizarea remunerațiilor se face trimestrial',
    short: 'Statutul prevede că repartizarea remunerațiilor se face trimestrial, iar copia privată se repartizează semestrial.',
    long:
      'Statutul UCMR-ADA prevede că repartizarea remunerațiilor se face de regulă trimestrial. ' +
      'Copia privată face excepție și se repartizează semestrial. ' +
      'Consiliul Director poate stabili alte termene, dar nu mai târziu de împlinirea a nouă luni de la expirarea anului calendaristic în care remunerațiile au fost colectate. ' +
      'Punct demonstrativ, derivat din Statutul UCMR-ADA (2025), art. 6.3.6; nu este o convocare oficială.',
    performer:
      'Termenul de repartizare nu îți schimbă drepturile; UCMR-ADA repartizează drepturi de autor, nu drepturi conexe de interpret.',
    songwriter:
      'Repartizarea trimestrială este termenul general; copia privată se repartizează semestrial.',
    producer:
      'Regula privește repartizarea drepturilor de autor de către UCMR-ADA, nu drepturile conexe ale producătorilor.',
    citations: [
      {page: 18, quote: 'Repartizarea remunerațiilor se face de regulă trimestrial', section: 'Art. 6.3.6'},
    ],
  },
  {
    id: 'ucmr-proxy-rules',
    assemblyId: 'ucmr-ada-aga-2026',
    societyId: 'ucmr-ada',
    documentId: 'ucmr-statut-2025',
    order: 3,
    title: 'Un membru poate împuternici un singur alt membru, prin procură notarială',
    short: 'Statutul prevede că un membru poate împuternici un singur alt membru, iar procura autentificată se depune cu cel puțin 2 zile înainte de adunare.',
    long:
      'Statutul UCMR-ADA prevede că un membru poate împuternici un singur alt membru să îl reprezinte și să își exercite votul în numele său. ' +
      'Membrul împuternicit poate reprezenta un singur membru. ' +
      'Împuternicirea se dă prin procură autentificată de un notar public și se depune în original la sediul UCMR-ADA cu cel puțin 2 zile înainte de adunare. ' +
      'Punct demonstrativ, derivat din Statutul UCMR-ADA (2025), art. 7.1.11 alin. (2)–(3); nu este o convocare oficială.',
    performer:
      'Regula privește reprezentarea la vot în Adunarea Generală a UCMR-ADA, societate a autorilor.',
    songwriter:
      'Dacă nu poți participa, poți împuternici un singur alt membru, cu procură notarială depusă cu 2 zile înainte.',
    producer:
      'UCMR-ADA nu reprezintă producătorii; regula se aplică membrilor mandanți ai societății.',
    citations: [
      {page: 22, quote: 'Un membru al UCMR-ADA poate împuternici un singur alt membru al UCMR-ADA să îl reprezinte și să voteze în numele său în cadrul Adunării Generale', section: 'Art. 7.1.11 alin. (2)'},
      {page: 22, quote: 'împuternicirea este acordată prin procură autentificată de un notar public', section: 'Art. 7.1.11 alin. (3) lit. c)'},
      {page: 22, quote: 'cu cel puțin 2 zile înainte de data Adunării Generale', section: 'Art. 7.1.11 alin. (3) lit. c)'},
    ],
  },
  {
    id: 'credidam-distribution-policy',
    assemblyId: 'credidam-aga-2026',
    societyId: 'credidam',
    documentId: 'credidam-statut-2019',
    order: 1,
    title: 'Politica de repartizare a sumelor se aprobă de adunarea generală',
    short: 'Statutul prevede că adunarea generală aprobă politica generală de repartizare a sumelor datorate titularilor de drepturi.',
    long:
      'Statutul CREDIDAM prevede că adunarea generală aprobă politica generală de repartizare a sumelor datorate titularilor de drepturi. ' +
      'Propunerea vine de la directorul executiv și este avizată de consiliul director. ' +
      'Aceeași adunare aprobă anual și utilizarea sumelor nerepartizate sau nerevendicate. ' +
      'Punct demonstrativ, derivat din Statutul CREDIDAM (2019), art. 12 alin. (13) lit. m) și n); nu este o convocare oficială.',
    performer:
      'Ca interpret, suma care ți se repartizează depinde de politica generală aprobată de adunarea generală.',
    songwriter:
      'CREDIDAM gestionează drepturi conexe ale interpreților; politica de repartizare descrisă aici nu stabilește drepturi de autor.',
    producer:
      'CREDIDAM nu reprezintă producătorii de fonograme; regula privește repartizarea către titularii de drepturi conexe ai interpreților.',
    citations: [
      {page: 14, quote: 'politica generală de repartizare a sumelor datorate titularilor de drepturi', section: 'Art. 12 alin. (13) lit. m)'},
      {page: 14, quote: 'aprobă anual utilizarea sumelor nerepartizate sau nerevendicate', section: 'Art. 12 alin. (13) lit. n)'},
    ],
  },
  {
    id: 'credidam-proxy-one-assembly',
    assemblyId: 'credidam-aga-2026',
    societyId: 'credidam',
    documentId: 'credidam-statut-2019',
    order: 2,
    title: 'Împuternicirea pentru adunarea generală este valabilă o singură dată',
    short: 'Statutul prevede că împuternicirea este valabilă pentru o singură adunare generală și nu poate fi dată înainte de publicarea anunțului.',
    long:
      'Statutul CREDIDAM prevede că fiecare titular de drepturi care a acordat un mandat asociației are dreptul la un vot în adunarea generală. ' +
      'Un membru poate desemna printr-o împuternicire o altă persoană sau entitate să participe și să își exercite votul în numele său. ' +
      'Împuternicirea este valabilă pentru o singură adunare generală și nu poate fi dată înainte de data publicării anunțului privind adunarea. ' +
      'Punct demonstrativ, derivat din Statutul CREDIDAM (2019), art. 12 alin. (6)–(7); nu este o convocare oficială.',
    performer:
      'Dacă nu poți participa, poți desemna o altă persoană prin împuternicire, în condițiile din statut.',
    songwriter:
      'Regula privește votul în adunarea generală a CREDIDAM, societate a interpreților; nu schimbă drepturile de autor.',
    producer:
      'CREDIDAM nu reprezintă producătorii; regula se aplică membrilor titulari de drepturi conexe ale interpreților.',
    citations: [
      {page: 12, quote: 'Fiecare titular de drepturi care a acordat un mandat asociaţiei are dreptul la un vot în cadrul adunării generale.', section: 'Art. 12 alin. (6)'},
      {page: 13, quote: 'Împuternicirea este valabilă pentru o singură adunare generală şi nu poate fi dată înainte de data publicării anunțului privind adunarea generală.', section: 'Art. 12 alin. (7)'},
    ],
  },
  {
    id: 'credidam-member-documents',
    assemblyId: 'credidam-aga-2026',
    societyId: 'credidam',
    documentId: 'credidam-statut-2019',
    order: 3,
    title: 'Membrii pot cere detalii despre sumele repartizate după 30 de zile',
    short: 'Statutul prevede că un membru poate cere detalii și documente despre sumele repartizate în ultimele 12 luni, după 30 de zile de la finalizarea repartiției.',
    long:
      'Statutul CREDIDAM prevede că membrii au dreptul să solicite detalii și documente despre sumele care li s-au repartizat. ' +
      'Cererea se face cu respectarea procedurii publicate pe site și nu mai devreme de 30 de zile de la finalizarea repartiției. ' +
      'Detaliile privesc ultimele 12 luni, pe categorii de drepturi gestionate și tipuri de utilizări, modul de calcul și reținerile aplicate. ' +
      'Punct demonstrativ, derivat din Statutul CREDIDAM (2019), art. 9 alin. (1) lit. i); nu este o convocare oficială.',
    performer:
      'Poți cere, după termenul de 30 de zile, detalii despre sumele repartizate în ultimele 12 luni.',
    songwriter:
      'Dreptul de informare privește sumele repartizate de CREDIDAM pentru drepturi conexe; nu acoperă drepturile de autor.',
    producer:
      'Regula se adresează membrilor CREDIDAM; producătorii de fonograme nu sunt reprezentați de această societate.',
    citations: [
      {page: 9, quote: 'dar nu mai devreme de 30 de zile de la finalizarea repartiției, detalii şi documente privind sumele care i-au fost repartizate în ultimele 12 luni', section: 'Art. 9 alin. (1) lit. i)'},
    ],
  },
];

export const societyAgendaById = new Map(societyAgenda.map(item => [item.id, item]));
