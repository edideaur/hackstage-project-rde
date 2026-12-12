# Modele AI, prețuri și limite de cost (EDI-43)

Starea acestui document: **modelul și checker-ul sunt alese, iar limitele sunt implementate.
Benchmark-ul real nu a fost rulat pentru că în această instalare nu există `LLM_API_URL` /
`LLM_API_KEY`.** Există însă un benchmark local pe mock (`bun run benchmark:mock`) care
verifică doar pipeline-ul, fără chei și fără rețea; rezultatul lui este în
`docs/ai-benchmark-mock.json` și are explicit `"model": "mock"` și `"realProvider": false`.
Tabelul de rezultate reale de mai jos spune „not run (no key)”.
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

### 3.1 Benchmark real (necesită chei)

Script: `bun run benchmark:ai` (sau `bun ./scripts/benchmark-ai.ts`). Fără cheie scrie
„no key, not run” și iese cu cod 0.

Comanda exactă, după ce există cheile reale:

```bash
# oprește dev serverul întâi (PGlite permite un singur proces) sau folosește o copie
LLM_API_URL="https://provider.example/v1/chat/completions" \
LLM_API_KEY="..." \
LLM_MODEL="muse-ember-1.1-free" \
LLM_CHECK_MODEL="haiku-class-model" \
bun run benchmark:ai
```

`AI_PRICE_INPUT_PER_MTOK` / `AI_PRICE_OUTPUT_PER_MTOK` (și variantele `AI_CHECK_*`) se adaugă
în aceeași comandă numai cu valorile confirmate de provider; altfel costul raportat rămâne 0.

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

### 3.2 Benchmark local pe mock (fără chei, fără bază de date)

```bash
bun run benchmark:mock
```

Comanda pornește `scripts/mock-llm-server.ts` pe un port liber (nu 3000), rulează aceleași
20 de puncte din `data/fixtures/upfr-benchmark-items.json` și oprește serverul la final.
Scrie `docs/ai-benchmark-mock.json`, unde primul câmp este `"model": "mock"`, iar
`"realProvider": false` este setat explicit.

Ce demonstrează: **corectitudinea pipeline-ului**, adică formatul OpenAI-compatible, JSON-ul
strict, parsarea cu `parseSummaryShape`, verificarea citatelor cuvânt cu cuvânt, calea de
neutralitate (listă de fraze + checker), măsurarea latenței p50/p95 și aplicarea formulei de
cost. Mock-ul poate simula latență, erori HTTP/JSON invalid și flag-uri de neutralitate prin
`MOCK_LLM_LATENCY_MS`, `MOCK_LLM_FAILURE_RATE`, `MOCK_LLM_FAIL_MODE` și
`MOCK_LLM_NEUTRALITY_FLAGS`.

Ce **nu** demonstrează: calitatea, acuratețea factuală sau fluența unui model real; latența,
disponibilitatea, limitele sau prețul providerului; faptul că un model real va produce JSON
valid ori citate verificabile. Nu folosiți cifrele din raportul mock într-o decizie despre
model.

### Rezultate

| Metrică | Muse Ember 1.1 Free | Haiku-class checker |
| --- | --- | --- |
| JSON validity (20) | not run (no key) | not run (no key) |
| Citation pass rate | not run (no key) | n/a |
| Neutrality flags | not run (no key) | not run (no key) |
| Latency p50 / p95 | not run (no key) | not run (no key) |
| Cost per document | not run (no key) | not run (no key) |

Rândul „mock” nu aparține acestui tabel: rezultatul lui este în `docs/ai-benchmark-mock.json`
și măsoară doar pipeline-ul. Nu completați acest tabel cu estimări. Rulați scriptul cu cheile
reale și copiați output-ul.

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

Exemplu de aritmetică — **cu simboluri, nu cu prețuri inventate**: dacă providerul ar
confirma `Pi` și `Po`, iar un document consumă `in_sumar` token-uri de intrare și `out_sumar`
de ieșire la fiecare din cele 2 încercări, atunci
`2 * (in_sumar/1e6*Pi + out_sumar/1e6*Po)` este costul sumarului, la care se adaugă
`in_checker/1e6*Pi_check + out_checker/1e6*Po_check`. Pentru 1.000 de întrebări:
`1000 * (in_ask/1e6*Pi + out_ask/1e6*Po)`. Înlocuiți `Pi`/`Po` cu prețurile reale abia după
ce le confirmați; acest repo nu conține valori de preț.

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
