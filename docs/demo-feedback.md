# Demo: feedback după o adunare trecută (EDI-64/65)

Seed-ul creează o a doua adunare demonstrativă, de data aceasta **încheiată**,
ca să poată fi arătate cardul „Cum a fost?” și sinteza din administrare fără să
inventăm o adunare reală.

## Traseul demo

1. `/members/assemblies` — două adunări marcate „Demonstrativ”: una viitoare
   (`upfr-aga-2026`) și una încheiată (`upfr-aga-past-demo`, „Adunarea Generală a
   Membrilor UPFR (demonstrativă, încheiată)”).
2. `/members/assemblies/upfr-aga-past-demo` — agenda are trei puncte aprobate,
   copiate cuvânt cu cuvânt din punctele UPFR verificate (aceleași citate, pagini
   și secțiuni). Bannerele marchează adunarea și agenda ca demonstrative.
3. Pe aceeași pagină, după agendă, apare cardul **„Cum a fost?”**. Un membru
   autentificat poate trimite o notă, ce l-a ajutat și ce l-a blocat. Răspunsul
   este privat și poate fi editat; rândurile demo existente apar doar ca stare
   inițială și nu sunt ale utilizatorului curent.
4. `/members/report` — adunarea trecută apare cu status „Încheiată”, badge
   „Demonstrativ” și contoarele de participare ascunse ca „prea puține date”.
   Susținerile de propuneri rămân vizibile pentru că se măsoară la nivel de
   societate, nu de adunare.
5. `/admin/feedback` (necesită cont de administrare) — sinteza pentru
   `upfr-aga-past-demo`: 6 răspunsuri, medie 3,8, distribuția notelor ascunsă
   sub prag, un singur blocaj publicat („Lipsă de timp”, 3) și 6 comentarii.
   CSV-ul se descarcă din același ecran.

## Ce este ilustrativ și ce nu

- Adunarea, locul și datele sunt eșantioane. `is_sample = true` și cuvântul
  „demonstrativă” apar în titlu și în interfață.
- Punctele de agendă nu sunt text nou: `pastAgendaSeed` copiază cele trei
  rânduri UPFR aprobate, inclusiv citatele. Testele verifică egalitatea cu setul
  verificat și rulează aceleași validări de citate ca pentru o ciornă AI.
- Feedbackul este marcat în text cu prefixul „Eșantion demonstrativ:”. Autorii
  sunt membrii demo deja existenți (`demo-member-01` … `demo-member-06`), nu
  persoane reale. Doar un rând are `share_name = true`, iar numele afișat este
  „Membru demo 1”; restul apar ca „Anonim”.
- Schema `assembly_feedback` nu are o coloană `is_sample`. De aceea datele demo
  sunt legate exclusiv de adunarea etichetată și au prefixul din comentariu.
  Pentru feedback real nu se folosește niciun prefix și niciun autor demo.
- Raportul public nu citește `assembly_feedback`. Feedbackul rămâne privat, iar
  adăugarea lui nu schimbă niciun contor public.

## Cum se creează și se verifică

Seed-ul rulează automat la pornire (`ensureDatabase()` → `seedDatabase()`).
Rândurile folosesc `ON CONFLICT ... DO NOTHING`, deci o a doua rulare nu
modifică numărul de rânduri.

Pentru o bază demo curată, folosește un director PGlite temporar:

```bash
PGLITE_DATA_DIR=/tmp/quorum-feedback-demo bun run dev
```

Verificări:

```bash
bunx tsc --noEmit
bun test src/server/seed-demo.test.ts src/server/feedback.test.ts
bun run build
```

Testele relevante:

- `src/server/seed-demo.test.ts` — cele două adunări demonstrative, copierea
  identică a agendei, feedbackul etichetat, sinteza admin cu pragul de 3 și
  raportul public cu contoare ascunse.
- `src/server/feedback.test.ts` — `/api/admin/feedback` și CSV-ul pentru
  `upfr-aga-past-demo`, plus fluxul normal de trimitere și ștergere.
- `src/server/tests/public-api.test.ts` — lista publică arată ambele adunări.
