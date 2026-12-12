# Email notifications (EDI-49)

Optional, opt-in email for four categories: assembly announced, proxy deadline (7/3/1 days),
proposal deadline, and new published summaries. Members who give no address get no email.

Code: `src/server/email.ts` (provider, queue, scanners, tokens), `src/server/email-templates.ts`
(Romanian HTML + plain text), `src/server/email-api.ts` (HTTP). UI: `/members/notifications`.

## Essential security email is separate

These categories are notifications. They are controlled by per-member preferences and always carry a
one-click unsubscribe. Security email (sign-in codes, recovery, account deletion) must **not** use
this queue or its preferences; send it through its own path, from a separate address/subdomain
(for example `securitate@` vs `notificari@`) so a spam complaint about notifications cannot hurt it.

## Provider and DPA

- Provider: [Resend](https://resend.com), REST API (`POST /emails`). Create the sending domain in the
  **EU region (eu-west-1, Ireland)** so mail is sent from the EU.
- Sign Resend's Data Processing Addendum (it includes the EU SCCs) before enabling real sends, and list
  Resend as a sub-processor in the privacy note. Resend is a US company; the EU region limits where
  sending happens but does not by itself remove the SCC requirement. Confirm with the DPO.
- The adapter is a small interface (`EmailProvider`); another EU provider (Brevo, Scaleway TEM,
  Mailjet) is a new `send()` implementation, nothing else changes.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `EMAIL_WORKER=1` | Turns the background worker on. Off by default. |
| `RESEND_API_KEY` | Resend API key. Without it (or without `EMAIL_FROM`) messages are recorded as `skipped` (`no_provider_configured`) and logged. |
| `EMAIL_FROM` | Sender, e.g. `Quorum <notificari@mail.example.ro>`. |
| `EMAIL_TOKEN_SECRET` | HMAC secret for unsubscribe links (falls back to `BETTER_AUTH_SECRET`; in dev a fixed fallback is used; production refuses to run without one). Rotating it invalidates old links. |
| `APP_URL` | Public base URL used in links (falls back to `BETTER_AUTH_URL`). |
| `EMAIL_WEBHOOK_SECRET` | Shared secret for `POST /api/email/webhook`. Unset: the endpoint answers 503. |
| `EMAIL_TICK_MS` | Worker interval, default 60000. |
| `EMAIL_SUMMARY_SETTLE_MINUTES` | Wait after the first approved summary before announcing (default 60). |
| `EMAIL_RETRY_BASE_MS` | First retry delay, default 60000. |
| `RESEND_API_URL` | Override the API base URL (tests, local stub). |

## How it works

- `email_preference (member_id, category, enabled)`: no row means off. `member.email`,
  `email_consent_at` and `email_suppressed_at` hold the optional address, the consent time and the
  bounce/complaint suppression. The address is collected only on the notifications page, together
  with an explicit consent checkbox; clearing it removes the address and turns every category off.
- Every tick scans for events and enqueues into `email_outbox`. `UNIQUE (member_id, event_key)` plus
  `ON CONFLICT DO NOTHING` means an event is never queued twice. Event keys:
  `assembly_announced:<id>`, `proxy_deadline:<id>:7d|3d|1d`, `proposal_deadline:<id>`,
  `summary_published:<id>`.
- Windows: proxy reminders go out when the deadline is in (3d,7d], (1d,3d] or (0,1d]; the proposal
  reminder in the last 3 days. Members who already prepared a proxy for that assembly are not reminded.
- "Announced" and "summary published" mail only goes to members who consented before the event, so
  opting in never triggers a backlog of old mail. Only assemblies that are upcoming and in the future count.
- The worker claims due rows atomically (`queued` to `sending`), re-checks consent, preference and
  suppression at send time (otherwise `skipped`), sends, then marks `sent`. Transient failures
  (network, 429, 5xx) retry with exponential backoff (1 min doubling, capped at 6 h, 5 attempts)
  and then become `failed`; other 4xx fail immediately. The outbox id is sent as the provider
  `Idempotency-Key`, so a retry after a crash does not duplicate the message.
- Every message has `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  (RFC 8058) plus visible links in HTML and text.
- Unsubscribe: `GET|POST /api/email/unsubscribe?token=...`. The token is an HMAC-signed
  `member|category`, needs no login and does not expire. It disables only that category and cancels
  queued mail of that category, then shows a Romanian confirmation page.

## Bounces and complaints

Configure a Resend webhook for `email.bounced` and `email.complained` pointing at

    https://<host>/api/email/webhook?secret=<EMAIL_WEBHOOK_SECRET>

(Resend cannot add custom headers; a proxy may send `x-webhook-secret` or `Authorization: Bearer`
instead. Keep the URL out of logs.) Behaviour:

- `email.complained`, and `email.bounced` with a Permanent or Undetermined type: the address is
  suppressed (`member.email_suppressed_at`), queued mail to it is skipped, and nothing more is sent.
  The notifications page shows a warning; entering a different address lifts the suppression.
- Transient bounces and other event types are acknowledged and ignored.
- Not implemented yet: Svix signature verification (the shared secret is the minimal protection) and
  an admin view of the outbox. Failed and skipped rows are in `email_outbox` with `last_error`.

## Testing sends

No real mail is needed:

1. `bun test src/server/email.test.ts` covers templates, windows, idempotency, opt-out, tokens, retries.
2. Run a local stub that accepts `POST /emails` and returns `{"id":"x"}`, then start the app with
   `RESEND_API_URL=http://127.0.0.1:<port> RESEND_API_KEY=test EMAIL_FROM='Quorum <n@quorum.test>'
   EMAIL_WORKER=1 EMAIL_TICK_MS=2000 bun ./server.ts`. Sign in as a member, save an address and the
   categories on `/members/notifications`, and create an assembly whose `proxy_deadline` is within 7 days.
3. Without `RESEND_API_KEY` the worker records `skipped` rows and logs them: safe for development.
4. Before real traffic, send a staging test to a mailbox you own and check Romanian diacritics,
   the plain-text part and the unsubscribe link, and run it through mail-tester or Gmail "Show original".

## Deliverability

- Send from a dedicated subdomain (for example `mail.example.ro`), not the apex.
- Publish the SPF and DKIM records Resend gives you for the domain and wait for it to verify.
- DMARC: start with `v=DMARC1; p=none; rua=mailto:...`, move to `quarantine` and then `reject` once
  reports are clean. Align the `From` domain with the DKIM domain.
- Keep volume low and predictable, send only to confirmed opt-ins, and honour suppression.
- Known gap: addresses are not verified (no double opt-in confirmation mail), so someone could enter
  another person's address. Each message carries a one-click unsubscribe and suppression limits the
  harm, but add a confirmation email before a wide beta.
