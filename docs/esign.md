# E-signature with print-and-sign fallback

Quorum can hand an unsigned proxy to a qualified electronic-signature provider when an
operator configures one. When no provider is configured — the normal state of this
prototype — the member keeps a fully usable print-and-sign flow. Quorum is **not** a
qualified trust service, never receives the signed document and never marks a proxy as
"submitted".

## What the member sees

- **Provider configured:** „Semnează electronic” is the primary action. It prepares (or
  updates) the proxy form, creates a signing request and sends the member to the
  provider's signing page. The provider is named in the UI. A qualified signature is
  mentioned only when the provider's signed webhook explicitly reports
  `signatureLevel: "qualified"`.
- **Provider not configured:** the same button is disabled with an explanation, and the
  print-and-sign card stays visible. The API returns `503` with the Romanian fallback
  message rather than silently doing nothing.
- **Always available:** „Printează / salvează ca PDF” opens the browser print dialog with
  an A4 model proxy (the print dialog's "Save as PDF" is the download path). The member is
  told to sign it with a pen, send it to the holder before the deadline and keep a copy.
  The card also states what Quorum does not do: it is not a qualified trust service, it
  does not receive the signed proxy, does not send it to the holder and does not mark the
  proxy as filed.

The ballot guide says the same thing in short: the personal guide is not an official
ballot, so it is not signed electronically; an official society document is signed from
the proxy section when a provider is configured. Printing the guide remains available.

## Configuration

| Variable | Meaning |
| --- | --- |
| `ESIGN_PROVIDER` | Provider name shown to members, for example `certsign` or `trans-sped`. |
| `ESIGN_API_URL` | Base URL of the operator's e-signature gateway. Must be `https` in production. |
| `ESIGN_API_KEY` | Bearer token for that gateway. |
| `ESIGN_WEBHOOK_SECRET` | Shared HMAC secret for provider callbacks. |
| `ESIGN_MOCK` | `1` enables the local mock provider. Ignored in production. |

The mock is refused when `NODE_ENV=production`. It returns a fake
`https://…/semnare/<id>` URL and needs no network. Use it only for development and tests.

### Gateway contract

`src/server/esign.ts` is provider-agnostic. A real deployment puts a small adapter at
`ESIGN_API_URL` that speaks this contract:

```http
POST {ESIGN_API_URL}/signing-requests
Authorization: Bearer {ESIGN_API_KEY}
Idempotency-Key: quorum-<hash of member + type + assembly + PDF>
Content-Type: multipart/form-data
```

Fields: `external_reference` (hashed member reference), `document_type` (`proxy` or
`ballot`), `assembly_id`, `title`, `file` (the unsigned PDF). The gateway must return:

```json
{"id": "provider-request-id", "signingUrl": "https://provider.example/sign/..."}
```

Quorum makes **one** attempt with a 15-second timeout. It does not retry automatically: a
timed-out POST may already have created a request at the provider. A member who retries
deliberately either reuses the same idempotency key (identical document) or creates a new
request after changing the form. Explicit re-requests are allowed; an already signed proxy
is refused with `409` so a duplicate hand-off is not created.

### Webhook contract

```http
POST /api/esign/webhook
X-ESign-Signature: sha256=<hex HMAC-SHA-256 of the raw request body>
Content-Type: application/json

{"event": "signed", "requestId": "provider-request-id",
 "signatureLevel": "qualified", "completedAt": "2026-12-12T10:00:00Z"}
```

```json
{"event": "failed", "requestId": "provider-request-id", "reason": "declined"}
```

`signatureLevel` is optional; only `simple`, `advanced` and `qualified` are accepted.
Anything else is stored as unknown and never shown as qualified. `completedAt` is optional
and defaults to the receipt time.

- Missing or invalid signature → `401`; no row is changed.
- Valid signature but unknown `requestId` → `404`.
- Duplicate delivery of the same status → `200 {"ok":true,"duplicate":true}`, with no second
  audit entry.
- `signed_by_member` is terminal: a late or replayed `failed` event cannot downgrade it.
  A late `signed` may upgrade an earlier `failed`.

Quorum never returns the signed document in this callback; the provider should send only
status metadata.

## What is stored

`esign_request` keeps one small row per hand-off:

| Column | Purpose |
| --- | --- |
| `id` | Local random id used in audit detail. |
| `member_id`, `assembly_id` | Whose proxy and which assembly. Cascades on account deletion. |
| `type` | `proxy` or `ballot`. |
| `provider`, `request_id` | Which provider and its request id. |
| `status` | `signing_requested`, `signed_by_member` or `failed`. Never `submitted`. |
| `signature_level` | Only what the provider confirmed (`simple`, `advanced`, `qualified`) or `NULL`. |
| `created_at`, `completed_at` | Hand-off and completion times. |

There is **no PDF column and no document bytes anywhere in the database**. The unsigned PDF
is built in memory and streamed to the provider in the same request; the signed document
lives with the member and the provider/holder. The API response never contains the document.
Signing URLs and tokens are not written to the audit log.

Audit actions: `proxy.esign.requested`, `proxy.esign.signed`, `proxy.esign.failed`
(`ballot.esign.*` exists for the same contract). Each entry keeps a hashed member reference,
provider, type, assembly, status and confirmed level. The client address is hashed with
`AUDIT_IP_SALT` like every other audit row. Document contents, holder names and signing
tokens are never logged.

## Qualified providers usable in Romania

This build ships no provider SDK and no credentials. The list is a starting point; verify
each provider on the current **Romanian eIDAS trusted list** before relying on it.

| Provider | Base | Notes |
| --- | --- | --- |
| certSIGN | Romania | Qualified trust service provider, qualified electronic signature. Commercial API/onboarding required. |
| Trans Sped | Romania | Qualified trust service provider, qualified electronic signature. |
| UTI Group | Romania | Qualified trust service provider; check current qualified services and API availability. |
| Evrotrust | Bulgaria (EU) | Qualified trust service provider usable across the EU under eIDAS; remote identity and qualified signing. |
| DocuSign / Adobe Acrobat Sign | International | Widely used e-signature platforms, but not themselves a Romanian qualified trust service. A qualified level needs their qualified/partner route and must be confirmed in the callback. |

Do not advertise a provider as qualified merely because `ESIGN_PROVIDER` is set. The UI only
shows „semnătură electronică calificată” after a signed webhook confirms
`signatureLevel: "qualified"`.

## Fallback policy and legal caveat

- Print-and-sign is the default and must keep working with no env configured. It is not a
  degraded mode.
- Quorum does not verify the society's formal proxy requirements, deadlines, capacity or
  the holder's mandate. The member must check the statute and the official convocation;
  a sample agenda is marked as such.
- A simple or advanced electronic signature may be enough for an internal society proxy,
  but that is a legal question for the society. Only the named provider can produce and
  confirm a qualified signature under eIDAS.
- Quorum is not a qualified trust service, does not provide qualified certificates, does
  not hold the signed document and does not act as the member's representative.
- The generated PDF is marked „model orientativ”; it is not an official society form.
  Replace it with the society's template before production use.

## Tests

No network and no provider account are required:

```bash
bun test src/server/esign.test.ts
```

The suite covers: unconfigured `503` plus fallback copy, mock request creation and URL,
missing/wrong/tampered webhook signatures, signed status with no bytes, idempotent retry,
failed status, auth on both member routes, no proxy marked submitted, config parsing, and a
fake HTTP fetch that proves one multipart attempt with no retry.

Manual mock check (development only):

```bash
PGLITE_DATA_DIR=/tmp/quorum-esign ESIGN_MOCK=1 ESIGN_PROVIDER=mock \
ESIGN_WEBHOOK_SECRET=dev-secret bun run dev
```

Sign in as a member, prepare a proxy, then press „Semnează electronic”. The response carries
a `signingUrl` and a `requestId`. Send a signed callback with:

```bash
BODY='{"event":"signed","requestId":"<id>","signatureLevel":"qualified"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac dev-secret -hex | sed 's/^.* //')
curl -X POST http://localhost:3000/api/esign/webhook \
  -H "Content-Type: application/json" -H "X-ESign-Signature: sha256=$SIG" -d "$BODY"
```

The proxy section then shows the confirmed signature (and „calificată” only because the
callback said so).
