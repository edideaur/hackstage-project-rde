# Quorum — 3-minute pitch

One idea per slide. Every number on a slide comes from a public source or is labelled
"illustrativ". The demo is handed off twice: the member app, then the tracking engine.

## Slide 1 — The moment (20 s)

> Ești artist. Societatea îți ia drepturile din streaming, radio și copia privată.
> O dată pe an are adunare generală. Agenda are 30 de pagini de limbaj juridic.
> Poți trimite procura — dar nu înțelegi pentru ce votezi.

**Visual:** one real agenda page, one highlighted clause.

**Spoken:** "Nu e o problemă de interes. E o problemă de înțelegere la timp."

## Slide 2 — The gap (20 s)

Three things are true at once:

- Decizia se ia cu câteva zile înainte de adunare.
- Documentele apar târziu și sunt scrise pentru juriști.
- Artistul nu are un loc unde să vadă ce înseamnă decizia pentru el.

**Visual:** timeline: convocare → agendă → termen procură → adunare.

## Slide 3 — What Quorum does (25 s)

1. **Explică agenda** în română simplă, cu citat și pagina din document.
2. **Arată impactul** pe rol: interpret, autor, producător.
3. **Strânge intenții private** și procuri pregătite — fără să țină voturi.
4. **Măsoară** câți membri au înțeles și au acționat, agregat și anonim.

**Visual:** phone frame with the assembly card + citation.

## Slide 4 — Demo: member app (35 s)

Path: home → assembly → open an agenda item → citation to the PDF page → private
intention → printable ballot guide → proxy preview.

Say explicitly:

- "Quorum nu ține voturi și nu primește procuri."
- "Intenția mea e privată; contează doar numărul agregat."
- "Rezumatul e generat, dar publicat doar după verificare umană."

**Fallback:** `DEMO_MODE=1` — the same screens work offline from pre-generated content.

## Slide 5 — Demo: the money that is not counted (35 s)

The engine takes one song, finds its uploads, separates official from copies and
lyrics/sped-up versions, and totals views per group. The earnings card shows an
estimate per society with an as-of date.

Say explicitly:

- "Cifrele demonstrative sunt ilustrative; nu sunt raportări YouTube reale."
- "Estimarea nu e o sumă confirmată de societate."
- "Nu persistăm câștigurile în baza noastră."

**Visual:** grouped uploads + total + "estimate only" badge.

## Slide 6 — Why now / why us (20 s)

- Societățile publică deja documentele; nimeni nu le traduce în decizie.
- AI-ul a devenit suficient de bun pentru citare verificabilă, nu pentru decizii.
- Echipa construiește prototipul cu date publice și un demo reproductibil.

**Visual:** three public document covers.

## Slide 7 — Model (20 s)

- Membrii: gratuit la hackathon; abonament mic pentru beta (TBD).
- Societăți: instrument de transparență, nu influență asupra votului.
- Labeluri: agregat, fără date personale.
- **Niciodată:** vânzare de date, voturi, procuri sau poziții de membru.

**Visual:** "ce vindem / ce nu vindem" two columns.

## Slide 8 — Ask (15 s)

- Un pilot cu o societate și 50–100 artiști.
- Acces la documentele publice ale următoarei adunări.
- Feedback de la 10 artiști după adunare.

**Close:** "Dacă un artist înțelege agenda cu o săptămână înainte, decizia se schimbă."

---

## Q&A — one page

**Conflict of interest.** Quorum nu are contract cu societățile pentru conținut și nu
primește bani pentru modificarea unui rezumat. Moderarea este pentru acuratețe și
neutralitate, nu pentru punct de vedere; fiecare editare e auditată.

**Why would societies cooperate?** Transparența reduce contestațiile și întrebările
repetitive. Pilotul nu cere acces la baza de membri și nu intermediază votul.

**Legal limits.** Nu suntem avocați și nu dăm consultanță juridică. Cităm documentul,
marcăm ce nu este confirmat și trimitem la textul oficial. Procurile se semnează și se
trimit de membru, nu de Quorum.

**Privacy.** Nume, apartenențe, intenții și susțineri; sesiune locală; fără OTP la
hackathon. Export și ștergere din cont. Fără analytics third-party fără consimțământ.

**Why not just a website?** Un site poate publica agenda. Quorum leagă agenda de
termenul de procurare, de intenția privată și de dovada că membrul a înțeles.

**AI accuracy.** Fiecare citat e verificat cuvânt cu cuvânt pe pagina indicată; dacă
eșuează, rezumatul nu se publică. Modelul nu are voie să recomande cum să votezi.

**What is not measured.** Nu putem susține cauzal că Quorum a schimbat un vot. Putem
arăta câți membri au deschis agenda, și-au înregistrat intenția sau au pregătit o
procura, agregat și cu prag de 3.

**What if documents arrive late?** Publicăm ce se știe, fără procuri, și marcăm clar
ce lipsește; pragul de pregătire este de 10 zile, iar sub 5 zile nu promitem rezumate.

---

## Rehearsal checklist

- [ ] 3:00 on a timer, twice, with the real device.
- [ ] Hand-off points: member app → engine → close.
- [ ] Offline run with `DEMO_MODE=1` and no network.
- [ ] Backup screenshots for every slide with a screen.
- [ ] Every number on a slide has a source or "ilustrativ".
