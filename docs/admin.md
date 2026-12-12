# Admin access and 2FA

## Hackathon state

- Admin accounts use the existing Better Auth email + password login at `/login?next=/admin`.
- Every admin API route goes through `requireAdmin()` in `src/server/admin-api.ts`.
- A member session (`quorum_member` cookie) is not accepted by admin routes.
- The admin UI only hides links; it is not the security boundary.

Local demo credentials come from `createAuth()` in `auth-server.ts`: when the server runs in development on localhost without configured credentials, the operator is `demo@everyday.gallery` / `gallery-preview`. Production must set `GALLERY_LOGIN_EMAIL` and `GALLERY_LOGIN_PASSWORD_HASH`, plus `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

## Before the beta (required)

1. Enable Better Auth's two-factor plugin with TOTP.
2. Require 2FA for every operator account and issue recovery codes.
3. Store recovery codes hashed; show them once.
4. Audit failed 2FA attempts and lock out after repeated failures.
5. Test recovery on a second device.
6. Remove the local demo credential path entirely from production builds.

Do not put real member data behind a password-only admin account.
