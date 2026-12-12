# Security operations

This page covers the admin two-factor gate, its audit trail and its lockout. The enrollment and recovery runbook lives in `docs/admin.md`.

## Threat model

The public and member areas are separate from `/admin`. The only admin account is the operator created by `createAuth()` in `auth-server.ts`. Production admin access requires all three:

1. the operator email + password,
2. a valid TOTP code from the enrolled authenticator, or one unused recovery code,
3. a Better Auth session whose user has `twoFactorEnabled` set.

`requireAdmin()` in `src/server/admin-api.ts` enforces step 3 on every admin API call. The UI is not the boundary: a session without a completed second factor gets 403 even if it has a valid password session (for example during first-time enrollment).

## Better Auth two-factor setup

`auth-server.ts` enables `twoFactor()` with:

- `issuer: 'Quorum'`, 6 digits, 30-second period;
- ten recovery codes of 10 characters, stored encrypted (`storeBackupCodes: 'encrypted'`);
- account lockout at 5 consecutive failed verifications for 15 minutes.

The plugin migration runs through the same `getMigrations(auth.options)` path as the rest of the auth schema. It adds `user.twoFactorEnabled`, the `twoFactor` table (`secret`, encrypted `backupCodes`, `verified`, `failedVerificationCount`, `lockedUntil`) and the verification rows used for the short-lived sign-in challenge.

## Proxy and headers

Only these auth endpoints are exposed to the app layer (`createAuthTwoFactorRoutes` in `src/server/admin-2fa.ts`):

- `POST /api/auth/two-factor/enable`
- `POST /api/auth/two-factor/verify-totp`
- `POST /api/auth/two-factor/verify-backup-code`
- `POST /api/auth/two-factor/generate-backup-codes`
- `POST /api/auth/two-factor/disable`

The proxy always answers with `Cache-Control: no-store` and injects the connection address into the `x-quorum-auth-ip` header used by Better Auth, instead of trusting a client-supplied forwarding header. `disable` additionally verifies a current TOTP code before forwarding, so password alone cannot turn 2FA off.

## Lockout policy

Two independent counters protect the challenge:

| Layer | Where | Threshold | Window | Lock |
| --- | --- | --- | --- | --- |
| Admin 2FA limiter | `src/server/admin-2fa.ts` (per process, keyed by connection IP) | 5 failed codes | 15 minutes | 15 minutes, answers 429 |
| Better Auth account lockout | `twoFactor.failedVerificationCount` / `lockedUntil` | 5 consecutive failures | persists in the auth DB | 15 minutes |
| Better Auth challenge budget | verification row per sign-in challenge | 5 attempts | challenge lifetime (10 minutes) | challenge invalidated, new sign-in required |

A successful TOTP or recovery code clears both the in-memory counter and the account counter. The in-memory map resets when the process restarts; the database lockout survives restarts. Generic Better Auth rate limits still apply per IP: sign-in 10/minute, 2FA enable/disable 10/minute, verification 20/minute.

The limiter is deliberately not configurable by an environment variable. Changing the policy means changing code, tests and this table together.

## Audit events

`logAudit()` writes these rows (details never contain a TOTP code, recovery code, secret or password):

| Action | Actor | Detail |
| --- | --- | --- |
| `admin.2fa.enabled` | operator email | factor `totp` |
| `admin.2fa.disabled` | operator email | — |
| `admin.2fa.verify_failed` | operator email or `operator` | factor, HTTP status, plugin error code, attempt count |
| `admin.2fa.lockout` | operator email or `operator` | factor, failed-attempt limit, `lockedUntil` |
| `admin.access_denied` | operator email or `anonim` | method, status 403, `reason: two_factor_required` when applicable |

Every event carries `ip_hash` from `hashIp()`, so the raw client address is never stored. Sign-in attempts keep the existing `admin.signin` / `admin.signin_failed` events.

## Development exemption

When `NODE_ENV=development`, the server listens on loopback **and** no operator credentials are configured, `createAuth()` seeds `demo@everyday.gallery` / `gallery-preview` and `server.ts` passes `enforceTwoFactor: false`. This is the only exemption: any deployment with configured operator credentials enforces 2FA even if `NODE_ENV=development`. There is no `SKIP_2FA` variable.

## Operational checklist

- Keep `BETTER_AUTH_DB_PATH` on persistent storage with tight file permissions; it holds the encrypted TOTP secret, recovery codes and sessions.
- Set `BETTER_AUTH_SECRET` (32+ characters) and `AUDIT_IP_SALT` in production. Rotating `BETTER_AUTH_SECRET` invalidates sessions and makes stored encrypted 2FA material unrecoverable.
- Keep `AUDIT_IP_SALT` stable so lockout and access-denied rows stay comparable.
- Store recovery codes offline, not in the repository or chat. Regenerate them from **Securitate** if they may have leaked.
- Review `admin.2fa.verify_failed` and `admin.2fa.lockout` rows after a lockout; repeated failures from one hash are a credential-stuffing signal.
- Test recovery on a second device before relying on it.
