# Modele AI, prețuri și limite de cost (EDI-43)

Starea acestui document: **modelul și checker-ul sunt alese, iar limitele sunt implementate.
Benchmark-ul nu a fost rulat pentru că în această instalare nu există `LLM_API_URL` /
`LLM_API_KEY`.** Tabelul de rezultate de mai jos spune explicit „not run (no key)”.
Nu există prețuri măsurate în acest repo; coloanele de preț sunt marcate „to confirm from
provider pricing”.

## 1. Alegerea modelelor

| Rol | Model | De ce |
| --- | --- | --- |
| Rezumat de agendă | `muse-ember-1.1-free` (`LLM_MODEL`) | Modelul planificat pentru sumar; temperatura 0.1, `response_format: json_object`, maximum 2 încercări. |
| Verificator de neutralitate | model Haiku-class (în issue: Haiku 5.5), setat prin `LLM_CHECK_MODEL` sau `NEUTRALITY_MODEL` | Doar etichetează formulări care recomandă votul; poate adăuga flag-uri, nu poate elimina verificarea offline. Timeout 10 s, fallback pe lista de fraze. |
| Întrebări membri | același model ca rezumatul (`LLM_MODEL`) | Răspuns doar din fragmente, cu citate verificabile. |

Checker-ul este opțional: fără `LLM_API_KEY`, atât rezumatele, cât și răspunsurile folosesc
căile offline (seed revizuit, respectiv căutare pe cuvinte-cheie).

## 2. Prețuri

Prețurile se citesc **numai din environment**, în USD per 1 000 000 (M) token-uri. Valoarea
implicită este `0`; dacă operatorul nu setează prețurile, costul înregistrat este 0 și nu
putem pretinde că am măsurat ceva.

| Variabilă | Semnificație | Valoare în repo |
| --- | --- | --- |
| `AI_PRICE_INPUT_PER_MTOK` | intrare, model sumar/ask | **to confirm from provider pricing** (implicit 0) |
| `AI_PRICE_OUTPUT_PER_MTOK` | ieșire, model sumar/ask | **to confirm from provider pricing** (implicit 0) |
| `AI_CHECK_PRICE_INPUT_PER_MTOK` | intrare, checker | **to confirm from provider pricing** (implicit: valoarea de mai sus) |
| `AI_CHECK_PRICE_OUTPUT_PER_MTOK` | ieșire, checker | **to confirm from provider pricing** (implicit: valoarea de mai sus) |

Înainte de beta, operatorul completează valorile din pagina de prețuri a providerului și le
trece în `.env`-ul de producție (nu în git). `GET /api/admin/ai-usage` arată costul calculat cu
aceste valori.

## 3. Protocol de benchmark (20 de puncte UPFR)

Script: `bun run benchmark:ai` (sau `bun ./scripts/benchmark-ai.ts`). Fără cheie scrie
„no key, not run” și iese cu cod 0.

Protocolul, când există cheie:

1. Se iau 20 de ferestre de fragmente din documentul UPFR (`chunk` cu `document_id` al
   politicii UPFR) și titlurile din `data/demo/summaries.json`, ca puncte de agendă.
2. Pentru fiecare punct se cere un rezumat cu modelul de sumar și se măsoară:
   - **JSON validity** — răspunsul parsează ca JSON și trece `parseSummaryShape`;
   - **citation pass rate** — fiecare citat apare cuvânt cu cuvânt pe pagina indicată;
   - **neutrality flags** — câte formulări de recomandare/judecată au fost găsite (listă de
     fraze + checker, dacă e configurat);
   - **latency** — milisecunde per apel, raportate ca p50 și p95.
3. Se rulează și checker-ul pe aceleași rezultate și se raportează JSON validity, flags și
   latența lui.
4. Se calculează costul cu prețurile din environment și se împarte la numărul de documente
   pentru „cost per document”.

### Rezultate

| Metrică | Muse Ember 1.1 Free | Haiku-class checker |
| --- | --- | --- |
| JSON validity (20) | not run (no key) | not run (no key) |
| Citation pass rate | not run (no key) | n/a |
| Neutrality flags | not run (no key) | not run (no key) |
| Latency p50 / p95 | not run (no key) | not run (no key) |
| Cost per document | not run (no key) | not run (no key) |

Nu completați acest tabel cu estimări. Rulați scriptul cu cheile reale și copiați output-ul.

## 4. Formula de cost

Fie `Pi` prețul de intrare și `Po` prețul de ieșire, în USD per 1M token-uri.

```
cost(apel) = input_tokens / 1_000_000 * Pi + output_tokens / 1_000_000 * Po
```

**Cost per document** (sumar + checker, maximum 2 încercări de sumar):

```
cost_doc = Σ attempt=1..2 [ in_sumar * Pi + out_sumar * Po ]
         + in_checker * Pi_check + out_checker * Po_check
```

**Cost per 1.000 de întrebări:**

```
cost_1000 = 1000 * ( in_ask * Pi + out_ask * Po )
```

Exemplu de aritmetică — **prețuri ipotetice, nu măsurate**: dacă providerul ar cere
`Pi = $0.50` și `Po = $1.50` per 1M token-uri, iar un document consumă 4.000 token-uri de
intrare și 800 de ieșire la fiecare din cele 2 încercări, atunci
`2 * (4000/1e6*0.50 + 800/1e6*1.50) = $0.0064` pentru sumar, la care se adaugă checker-ul.
La 1.000 de întrebări cu 2.000 token-uri intrare și 300 ieșire:
`1000 * (2000/1e6*0.50 + 300/1e6*1.50) = $1.45`. Înlocuiți `Pi`/`Po` cu prețurile reale
înainte de a folosi cifrele într-o decizie.

## 5. Limite, rate limit și kill switch

| Control | Variabilă | Implicit | Efect |
| --- | --- | --- | --- |
| Buget lunar global | `AI_MONTHLY_CAP_USD` | `5` | La atingere, niciun apel nou; se servește fallback. |
| Cap pe sumar | `AI_CAP_SUMMARY_USD` | `3` | Blochează doar feature-ul `summary`. |
| Cap pe checker | `AI_CAP_CHECK_USD` | `1` | Blochează doar feature-ul `check`. |
| Cap pe întrebări | `AI_CAP_ASK_USD` | `2` | Blochează doar feature-ul `ask`. |
| Kill switch | `AI_KILL_SWITCH` | oprit | `1`/`true`/`yes`/`on` blochează toate apelurile imediat. |
| Rate limit per membru | `AI_MEMBER_REQUESTS_PER_HOUR` | `30` | Numără apelurile din `ai_usage` în ultima oră, pe un hash de membru. |
| Rate limit întrebări | cod existent | `20`/oră | Rămâne în `question_log`, înainte de orice apel. |

Ordinea verificărilor: kill switch → buget lunar → cap pe feature → rate limit per membru.
Fiecare apel se înregistrează în `ai_usage` (feature, model, token-uri, cost, hash de membru)
**fără textul promptului sau al răspunsului**. Tabela are numai coloane numerice și hash-ul.

## 6. Fallback

Când un control blochează apelul, utilizatorul nu vede o eroare tehnică:

- **Ask**: răspunsul vine din căutarea locală în documente, cu citate pe pagină, plus
  `aiLimited: true` și mesajul „Asistentul AI este temporar indisponibil din cauza limitelor
  de cost…”.
- **Sumar admin**: `generateDraftForItem` întoarce `status: "fallback"` și lasă în loc
  rezumatele revizuite existente; punctul nu este marcat ca publicat.
- **Checker**: dacă bugetul checker-ului este atins, verificarea continuă cu lista de fraze
  offline; nu blochează un rezumat valid.

Nicio cale nu aruncă o excepție către browser și nicio cale nu publică automat un rezumat.

## 7. Diagnostic admin

`GET /api/admin/ai-usage` (doar admin) întoarce luna curentă, costul total, breakdown pe
`summary`/`check`/`ask`, cap-urile și suma rămasă, plus starea kill switch-ului. Ruta este
`no-store`. Dacă se adaugă ulterior o rută de schimbare a cap-ului sau a kill switch-ului,
ea trebuie să scrie un rând `logAudit()`; în acest build nu există o astfel de rută.
