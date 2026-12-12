# Mod demo (offline-safe)

Scopul modului demo este ca prezentarea să nu depindă niciodată de un apel live
la model sau de Wi-Fi-ul locației. Toate rezumatele afișate, citatele și
răspunsurile pregătite sunt salvate înainte de demo, în JSON versionat, și sunt
incluse în binar la build.

Pornește aplicația cu:

```bash
DEMO_MODE=1 bun run dev        # sau `bun run start` pe build-ul compilat
```

Sunt acceptate `DEMO_MODE=1` și `DEMO_MODE=true` (și `yes`/`on`).

## Ce este pre-generat

| Fișier | Conținut |
| --- | --- |
| `data/demo/summaries.json` | cele trei puncte UPFR aprobate: titlu, rezumat scurt și lung, textele de impact pentru interpret / autor / producător, citări cu pagină și secțiune, documentul sursă, sha256, `generatedAt` și `reviewedAt` |
| `data/demo/qa.json` | șase întrebări reprezentative pentru demo, fiecare cu răspunsul exact și citările lui, marcate `cached: true` |

Datele nu sunt rescrise de mână: `bun run demo:precache` exportă rândurile
`agenda_item` cu status `approved` (sau, dacă baza de date nu poate fi citită,
rândurile din `src/server/seed.ts`). Fiecare citare este verificată cuvânt cu
cuvânt pe pagina indicată înainte de scriere; dacă o citare nu mai există în
text, scriptul se oprește cu eroare și nu suprascrie cache-ul bun.

Ambele fișiere sunt importate la build (`src/server/demo-mode.ts`), deci binarul
compilat nu citește fișiere de pe disc la runtime.

Chunk-urile documentului nu sunt duplicate în JSON: ele stau în baza PGlite
locală (`data/quorum-db`, sau directorul dat de `PGLITE_DATA_DIR`), populată de
`seedDatabase()` ori de `ingest:upfr`. Modul demo le folosește doar local, ca să
confirme citările; nu descarcă PDF-ul și nu interoghează niciun serviciu.

## Cum regenerezi după ce se schimbă PDF-ul

```bash
bun run ingest:upfr --force     # reindexează PDF-ul și verifică citările agendei
bun run demo:precache           # rescrie data/demo/summaries.json și qa.json
```

Note:

- Oprește serverul de dezvoltare înainte: PGlite permite un singur proces. Pentru
  un director separat folosește `PGLITE_DATA_DIR=/tmp/quorum-demo`.
- Scriptul tipărește câte puncte și întrebări a scris, dimensiunea fișierelor,
  sha256-ul PDF-ului și dacă un model LLM este configurat. Chiar dacă este
  configurat, scriptul copiază conținutul aprobat; nu face apeluri în rețea.
- Rulează din nou `bunx tsc --noEmit` și `bun run build` după regenerare, ca
  JSON-ul nou să intre în build.

## Ce este dezactivat în DEMO_MODE

- `src/server/summary-generator.ts` nu apelează modelul. `generateDraftForItem`
  întoarce rezumatul pre-generat cu `status: 'cached'` și
  `source: 'pre-generated'`, fără să interogheze baza de date. `generateSummary`
  și adaptorul HTTP refuză explicit orice apel.
- `src/server/ask-api.ts` răspunde numai din `data/demo/qa.json`. Potrivirea
  ignoră diacriticele, majusculele și punctuația. Dacă întrebarea nu este în
  cache, răspunsul este mesajul „Mod demo: răspunsul nu este în cache…” plus
  sugestii din întrebările pregătite. Nu se face `fetch`.
- `POST /api/admin/summaries/generate` răspunde cu `status: 'demo_mode'`.
  Butonul „Generează ciornă cu AI” este dezactivat, iar ecranul de administrare
  afișează explicația. Editarea și aprobarea rămân locale, pentru corecții în
  timpul probei.
- `GET /api/health` include `demo: {mode, label, summaries, questions,
  generatedAt, documentSha256}`, iar `GET /api/assembly` marchează fiecare punct
  cu `isPreGenerated`.

Interfața arată discret „Mod demo: conținut pre-generat” pe pagina adunării și
„Pre-generat pentru demo” pe cardurile de rezumat și pe răspunsurile din cache.
Mock-ul de drepturi și plăți era deja etichetat.

## Checklist offline

1. Pornește cu `DEMO_MODE=1` și deschide `/members/assemblies/upfr-aga-2026`.
2. Verifică bannerul „Mod demo: conținut pre-generat” și cele trei puncte cu
   citări și linkuri `#page=`.
3. Salvează o intenție de vot și șterge-o; contorul anonim se actualizează.
4. Deschide o propunere și confirmă contorul de susțineri.
5. Deschide „Drepturi și plăți” și confirmă eticheta de mock.
6. Pune una dintre întrebările din `data/demo/qa.json` (de exemplu „Cum se
   împarte suma pentru copie privată?”). Răspunsul apare cu badge-ul
   „Pre-generat pentru demo”.
7. Pune o întrebare care nu este în cache: apare mesajul de mod demo, fără
   eroare de rețea.
8. Oprește Wi-Fi-ul și repetă pașii 1–7.

## Cum verifici că nu există apeluri în afară

- `bun test src/server/demo-mode.test.ts` rulează cu `fetch` înlocuit de o
  funcție care aruncă eroare; testele acoperă Q&A din cache, întrebarea
  necunoscută și generarea de rezumate.
- `grep -R "fetch(" src/server/summary-generator.ts src/server/ask-api.ts` arată
  doar adaptoarele de model, ambele blocate de `isDemoMode()`.
- `curl -s localhost:3000/api/health` trebuie să conțină `"mode":true`.
- Nu seta `LLM_API_URL` / `LLM_API_KEY` în mediul demo; chiar dacă există,
  `DEMO_MODE` le ignoră.

## Service worker

`public/sw.js` (versiunea `quorum-v2`) precachează shell-ul: `/members`,
`/members/assemblies`, `/members/assemblies/upfr-aga-2026`, manifestul și
icoanele. Navigările sunt servite din cache când rețeaua lipsește, iar
`/api/*` nu este niciodată cache-uit — răspunsurile API vin din serverul local
pornit pe laptop. Dacă adaugi o rută nouă în fluxul demonstrativ, adaug-o în
`SHELL` și crește `VERSION`.

## Limite cunoscute

- Întrebările libere nu primesc răspuns nou în modul demo; ele primesc mesajul
  offline. Adaugă întrebarea în lista `qaDrafts` din `scripts/precache-demo.ts`
  și regenerează dacă vrei să fie acoperită.
- `generatedAt` din JSON este momentul ultimei rulări `demo:precache`;
  `reviewedAt` vine din rândul aprobat.
- Modul demo nu schimbă datele din baza de date și nu împiedică editarea
  locală din administrare.
