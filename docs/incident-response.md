# Incident response (one page)

Use this for any suspected security or availability incident at Quorum. Copy it into the incident ticket and fill in the timestamps as you go. The technical controls it refers to live in [`docs/security.md`](./security.md); admin 2FA is EDI-62.

## Who is called

Fill this table in before real member data arrives and keep a printed copy.

| Role | Name | Contact | When |
| --- | --- | --- | --- |
| On-call engineer | `<name>` | `<phone>` | First call, 24/7 |
| Backup engineer | `<name>` | `<phone>` | If on-call is unreachable in 15 min |
| Product owner / data controller | `<name>` | `<phone>` | Every SEV1/SEV2, decides member communication |
| Legal / DPO | `<name>` | `<email>` | Any personal-data exposure |
| Hosting provider support | — | provider console | Infrastructure or region issue |

Escalate in that order. Do not wait for a perfect diagnosis to call the next person.

## Severity

| Level | Examples | First response | Member/authority |
| --- | --- | --- | --- |
| SEV1 | Confirmed leak of member data, admin account taken over, production database lost, site serving malware | 15 min, all hands | Owner + DPO immediately; GDPR clock starts |
| SEV2 | Suspected access, secret exposed but not yet used, widespread sign-in failure, backup missing > 26 h | 1 h | Owner same day; assess notification |
| SEV3 | Single abusive client, one route down, failed deploy with rollback | 4 h | Internal note |
| SEV4 | Low-risk finding, dependency advisory with a workaround | Next working day | Patch SLA in `docs/security.md` |

## First hour

1. **Declare and timestamp.** Open the incident ticket, set the severity, name an incident lead, start the timeline (UTC).
2. **Preserve evidence before changing anything.** Snapshot the host and database, copy proxy/application logs, record the backup filename and hash. Do not delete sessions, files or containers until the snapshot exists. Never paste secrets, tokens or member data into the ticket — reference the vault entry instead.
3. **Contain.**
   - Rotate the affected secret in the host vault and redeploy (`BETTER_AUTH_SECRET`, `DATABASE_URL`, `LLM_API_KEY`, `ENGINE_API_TOKEN`, `EMAIL_WEBHOOK_SECRET`, VAPID keys).
   - Rotating `BETTER_AUTH_SECRET` signs out every admin; admins sign in again with password + 2FA.
   - If member tokens may be exposed: `DELETE FROM member_session;` (members are signed out, no other data is lost).
   - Block the abusive address at the edge or put the site into maintenance; keep `/api/health` reachable for monitoring.
   - If an admin account is locked by the brute-force guard during a real incident, confirm the attempts are not an attack in progress, then restart the process — the in-memory lockout clears. Better Auth's limiter also resets on restart.
4. **Assess personal data.** Member names, society memberships, membership-proof uploads, email addresses and private vote intentions are personal data. State explicitly which of these were reachable.

## GDPR: 72 hours

If personal data may have been exposed, the controller must notify the Romanian supervisory authority (ANSPDCP) **within 72 hours of becoming aware** (GDPR Art. 33), even if the investigation is incomplete — say what is known and what is still being checked. If the risk to members is high, tell affected members without undue delay (Art. 34). The DPO owns the filing; engineering supplies the facts, timeline and affected-record estimate. Log the decision and its reasoning even when notification is not required.

## How members are told

Channels, in order: in-app banner on `/members`, then email and push to affected members (EDI-49 / EDI-50), then a note on the public page. Keep the wording plain, in Romanian, without blame or speculation.

Template:

> Pe `<data>` am descoperit că `<ce s-a întâmplat>`. Au fost afectate: `<date>`. Am făcut deja: `<măsuri>`. Ce ai de făcut: `<pași sau „nimic”>`. Întrebări: `<email>`. Revenim cu o actualizare până pe `<data>`.

Include: what happened, which data was involved, what has been done, what the member should do (often nothing; after session exposure, that they were signed out), a monitored contact address, and the next update time. Publish the same statement on the public page. Do not name affected members or repeat sensitive details in the notification.

## After

Blameless review within 5 working days: what happened, what detected it, what slowed the response, owners and dates for follow-ups. Update this page and `docs/security.md` if the process failed anywhere. Add regression tests for the technical cause where possible.
