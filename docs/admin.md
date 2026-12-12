# Admin access and 2FA

## Hackathon state

- Admin accounts use the existing Better Auth email + password login at `/login?next=/admin`.
- Every admin API route goes through `requireAdmin()` in `src/server/admin-api.ts`.
- A member session (`quorum_member` cookie) is not accepted by admin routes.
- The admin UI only hides links; it is not the security boundary.

Local demo credentials come from `createAuth()` in `auth-server.ts`: when the server runs in development on localhost without configured credentials, the operator is `demo@everyday.gallery` / `gallery-preview`. Production must set `GALLERY_LOGIN_EMAIL` and `GALLERY_LOGIN_PASSWORD_HASH`, plus `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

## Citation and neutrality checks

Every generated draft is checked before it can be published:

- Each citation must appear word for word on the page it names. Whitespace, quote style, dashes, non-breaking spaces, case and diacritics are ignored; changed words, numbers, paraphrases, truncated fragments and wrong pages still fail. A wrong page reports the page where the quote was actually found.
- The text is checked against a Romanian banned-phrase list for recommendations and judgment ("ar trebui să votezi", "votați pentru", "recomandăm", "cel mai bun", "evident că").
- If `LLM_API_URL` and `LLM_API_KEY` are set, a cheaper model (`LLM_CHECK_MODEL`) can add neutrality flags. It can only add flags, has a timeout, and falls back to the phrase list on any error. Without a key the app is fully offline.

The generator retries once, sending the failures back to the model. If the retry still fails, the draft stays `needs_review` and the failed report is stored in `agenda_item.checks`. The review screen shows the per-citation reason and the neutrality flags.

Approval is blocked (HTTP 409 plus a `summary.approve_blocked` audit row) while any citation or neutrality check fails, and no summary can be approved without at least one citation. There is deliberately no one-click override: an admin must fix the text or the citation and save it, which recomputes the checks. This keeps the rule "no quote, no publication; no recommendation, no publication" true even for an operator mistake.

## Before the beta (required)

1. Enable Better Auth's two-factor plugin with TOTP.
2. Require 2FA for every operator account and issue recovery codes.
3. Store recovery codes hashed; show them once.
4. Audit failed 2FA attempts and lock out after repeated failures.
5. Test recovery on a second device.
6. Remove the local demo credential path entirely from production builds.

Do not put real member data behind a password-only admin account.
