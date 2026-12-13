import {PDFDocument, StandardFonts} from 'pdf-lib';
import type {Assumption, Connection, Usage, WorkspaceKind} from '../../shared/royalty';
import {transact, type Database} from '../db';

const marker = '# SYNTHETIC QUORUM DEMO';
export const demoRepertoire = [
  marker,
  'work_id,title,iswc,society_id,share',
  'W01,Neon de mai,T0000000011,rosong,1',
  'W02,Sticlă și fum,,rosong,1',
  'W03,După ploaie,T0000000033,rosong,1',
  'W04,Ultimul tren,T0000000044,rosong,1',
  'W05,Lumină rece,T0000000055,rosong,0.5',
  'W06,În aer,T0000000066,rosong,1',
  'W07,Orizont,T0000000077,rosong,1',
  'W08,Ora albastră,T0000000088,rosong,1',
  'W09,Ecouri de sticlă,T0000000099,rosong,1',
  'W10,Pas de noapte,T0000000101,rosong,1',
  'W11,Linia nordului,T0000000112,rosong,0.5',
  'W12,Vara de ieri,T0000000123,rosong,1',
  'W13,Marea dintre noi,T0000000134,rosong,1',
  'W14,Aprinde strada,T0000000145,rosong,1',
  'W15,Hartă fără margini,T0000000156,rosong,1',
  'W16,Ultima lumină,T0000000167,rosong,0.75',
  'W17,Poarta de est,T0000000178,rosong,1',
].join('\n');

export const demoStatement = [
  marker,
  'work_id,title,iswc,society_id,country,period,paid_ron,share',
  'W01,,T0000000011,rosong,IT,2025-Q1,3340.00,1',
  'W02,,,rosong,IT,2025-Q1,0.00,1',
  'W03,,T0000000033,rosong,ES,2025-Q2,0.00,1',
  'W04,,T0000000044,rosong,DE,2025-Q2,500.00,1',
  'W05,,T0000000055,rosong,GB,2025-Q3,230.00,0.25',
  'W07,,T0000000077,rosong,FR,2025-Q1,800.00,1',
  'W08,,T0000000088,rosong,US,2025-Q1,412.50,1',
  'W09,,T0000000099,rosong,CA,2025-Q2,295.25,1',
  'W10,,T0000000101,rosong,NL,2025-Q1,780.00,1',
  'W11,,T0000000112,rosong,SE,2025-Q2,338.60,0.5',
  'W12,,T0000000123,rosong,GR,2025-Q3,96.40,1',
  'W13,,T0000000134,rosong,PT,2025-Q2,205.00,1',
  'W14,,T0000000145,rosong,BE,2025-Q1,452.35,1',
  'W15,,T0000000156,rosong,AU,2025-Q2,612.20,1',
  'W16,,T0000000167,rosong,AT,2025-Q3,140.00,0.75',
  'W17,,T0000000178,rosong,PL,2025-Q2,502.70,1',
  ',,,rosong,FR,2025-Q1,2400.00,',
  ',,,rosong,DE,2025-Q2,1850.00,',
  'TOTAL,12955.00',
].join('\n');

export const demoArtistStatement = [
  marker,
  'work_id,title,iswc,society_id,country,period,paid_ron,share',
  'W01,Neon de mai,T0000000011,rosong,IT,2025-Q1,1670.00,0.5',
  'W02,Sticlă și fum,,rosong,IT,2025-Q1,0.00,0.5',
  'W08,Ora albastră,T0000000088,rosong,US,2025-Q1,206.25,0.5',
  'W10,Pas de noapte,T0000000101,rosong,NL,2025-Q1,390.00,0.5',
  'W13,Marea dintre noi,T0000000134,rosong,PT,2025-Q2,102.50,0.5',
  'TOTAL,2368.75',
].join('\n');

export const demoUsage: Usage[] = [
  {id: 'demo-yt-01', workRef: 'W01', month: '2025-02-01', country: 'IT', views: 1_100_000, labelBani: 1_450_000},
  {id: 'demo-yt-02', workRef: 'W02', month: '2025-03-01', country: 'IT', views: 3_900_000, labelBani: 3_810_000},
  {id: 'demo-yt-03', workRef: 'W03', month: '2025-04-01', country: 'ES', views: 1_200_000, labelBani: 750_000, covered: false},
  {id: 'demo-yt-04', workRef: 'W04', month: '2025-05-01', country: 'DE', views: 950_000, labelBani: 680_000, conflict: true},
  {id: 'demo-yt-05', workRef: 'W05', month: '2025-08-01', country: 'GB', views: 790_000, labelBani: 550_000},
  {id: 'demo-yt-06', workRef: 'W06', month: '2025-12-01', country: 'FR', views: 1_300_000, labelBani: 1_100_000},
  {id: 'demo-yt-07', workRef: 'W07', month: '2025-03-01', country: 'FR', views: 870_000, labelBani: 400_000, ugcViews: 570_000},
  {id: 'demo-yt-08', workRef: 'W08', month: '2025-03-01', country: 'US', views: 123_000, labelBani: 285_000},
  {id: 'demo-yt-08-ca', workRef: 'W08', month: '2025-09-01', country: 'CA', views: 28_000, labelBani: 55_000},
  {id: 'demo-yt-09', workRef: 'W09', month: '2025-05-01', country: 'CA', views: 87_000, labelBani: 138_000},
  {id: 'demo-yt-10', workRef: 'W10', month: '2025-02-01', country: 'NL', views: 224_000, labelBani: 442_000},
  {id: 'demo-yt-11', workRef: 'W11', month: '2025-04-01', country: 'SE', views: 175_000, labelBani: 321_000},
  {id: 'demo-yt-12', workRef: 'W12', month: '2025-08-01', country: 'GR', views: 41_000, labelBani: 52_000},
  {id: 'demo-yt-13', workRef: 'W13', month: '2025-06-01', country: 'PT', views: 81_000, labelBani: 98_000},
  {id: 'demo-yt-14', workRef: 'W14', month: '2025-01-01', country: 'BE', views: 139_000, labelBani: 212_000},
  {id: 'demo-yt-15', workRef: 'W15', month: '2025-05-01', country: 'AU', views: 166_000, labelBani: 308_000},
  {id: 'demo-yt-16', workRef: 'W16', month: '2025-07-01', country: 'AT', views: 52_000, labelBani: 83_000},
  {id: 'demo-yt-17', workRef: 'W17', month: '2025-04-01', country: 'PL', views: 226_000, labelBani: 291_000},
].map(row => ({covered: true, conflict: false, ugcViews: 0, ...row}));

export const demoAssumptions: Assumption[] = [
  {country: 'IT', rate: 380, lagMonths: 9}, {country: 'ES', rate: 290, lagMonths: 9},
  {country: 'DE', rate: 430, lagMonths: 12}, {country: 'GB', rate: 420, lagMonths: 12},
  {country: 'FR', rate: 390, lagMonths: 15},
  {country: 'US', rate: 510, lagMonths: 10}, {country: 'CA', rate: 450, lagMonths: 10},
  {country: 'NL', rate: 460, lagMonths: 9}, {country: 'SE', rate: 500, lagMonths: 12},
  {country: 'GR', rate: 285, lagMonths: 12}, {country: 'PT', rate: 320, lagMonths: 12},
  {country: 'BE', rate: 425, lagMonths: 9}, {country: 'AU', rate: 475, lagMonths: 12},
  {country: 'AT', rate: 440, lagMonths: 9}, {country: 'PL', rate: 300, lagMonths: 10},
].map(row => ({...row, commission: 0.2, source: `SYNTHETIC QUORUM DEMO · ${row.country}`, confidence: 'demo'}));

export const demoAsOf = new Date('2026-12-12T00:00:00Z');

export function demoUsageFor(kind: WorkspaceKind) {
  if (kind === 'label') return demoUsage;
  const artistWorks = new Set(['W01', 'W02', 'W08', 'W10', 'W13']);
  const rows = kind === 'artist_self' ? demoUsage.filter(row => artistWorks.has(row.workRef)) : demoUsage;
  return rows.map(row => ({...row, labelBani: null}));
}

export function demoConnection(kind: WorkspaceKind): Connection {
  if (kind === 'artist_self') {
    return {account: 'artist@novalune.example', kind: 'channel',
      capabilities: {channels: 1, claims: 0, revenue: false}, synthetic: true};
  }
  return {account: kind === 'label' ? 'label.admin@lumen.example' : 'publisher@lumen.example', kind,
    capabilities: {channels: kind === 'label' ? 6 : 0, claims: kind === 'label' ? 74 : 0, revenue: kind === 'label'}, synthetic: true};
}

export async function makeDemoPdf(statement: string) {
  const document = await PDFDocument.create();
  document.setTitle('SYNTHETIC QUORUM DEMO — RoSong statement');
  const page = document.addPage();
  const font = await document.embedFont(StandardFonts.Courier);
  page.drawText(statement, {font, size: 8, x: 25, y: 800, lineHeight: 15});
  return document.save();
}

export async function seedRoyaltyCivicDemo(db: Database) {
  await transact(db, async tx => {
    await tx.query(`
      INSERT INTO public.society (id,name,full_name,rights_type,collects,represents,sort_order)
      VALUES ('rosong','RoSong','RoSong (societate fictivă)','authors','Drepturi de autor','Autori și editori',99)
      ON CONFLICT (id) DO NOTHING
    `);
    await tx.query(`
      INSERT INTO public.proposal (id,society_id,title,summary,rationale,requested_action,status,is_sample,origin_issue_type)
      VALUES ('rosong-foreign-statements','rosong','Publicați extrase detaliate pentru veniturile din străinătate',
        'Extrasele ar indica piesa, țara și perioada pentru fiecare sumă.',
        'Membrii ar putea compara utilizările din străinătate cu sumele primite.',
        'Publicarea de extrase cu un rând pentru fiecare piesă, țară și perioadă.',
        'open',true,'unallocated_foreign')
      ON CONFLICT (id) DO NOTHING
    `);
    await tx.query(`
      INSERT INTO public.issue_fix_link (id,issue_type,society_id,proposal_id,explanation)
      VALUES ('596fd312-c5ac-4200-a196-eac7abe7269b','unallocated_foreign','rosong','rosong-foreign-statements',
        'Un extras cu rânduri pe piesă ar permite membrilor să atribuie sumele primite.')
      ON CONFLICT (id) DO NOTHING
    `);
  });
}
