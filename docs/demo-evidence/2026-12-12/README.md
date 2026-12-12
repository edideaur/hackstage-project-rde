# Demo evidence — 2026-12-12

Screenshots captured from the Quorum source server on **2026-12-12**, before any
rehearsal. They are a fallback set, not proof that a rehearsal or video happened.

## Capture conditions

- Worktree: `edi-t25` at commit with the demo pack.
- Server: `PGLITE_DATA_DIR=/tmp/quorum-shots PORT=4319 NODE_ENV=development DEMO_MODE=1 SENTRY_DSN= bun ./server.ts`
  (source mode; compiled binary needs `DATABASE_URL`).
- Fresh PGlite database; seed values are current, so the sample assembly date is
  computed from 2026-12-12 and reads "12 martie 2027".
- Browser: Helium, 1854×995 desktop viewport, no device emulation.
- Member session: joined as "Ana Demo" with UPFR only.
- Admin session: local development operator (`demo@everyday.gallery`).
- Format: JPEG, quality 70. No candidate data, no real member data.

## Files

| File | Screen | sha256 |
| --- | --- | --- |
| `00-home-signed-out.jpg` | `/members`, signed out | `a6f860aba913b1b5271888ccfcd6dec3ada95fa8ba7ee7b266a804add157404e` |
| `01-home-signed-in.jpg` | `/members`, signed in | `8b066aceda697109962e2d7bcdc750a4635cdbe4a0fbdf57f26c9ce2ce15c22d` |
| `02-assembly.jpg` | `/members/assemblies/upfr-aga-2026`, top | `25e2b5ce75f950549fbe1f3d7e89b8712eb07e87b49b6a23ad5643812b2eb9c9` |
| `03-citation.jpg` | same, item 1 with citation, intention and counts | `ce6e8fd192b395142df043654d0e6faa4e1a9ce20b83dbca99a4f9154fb09a74` |
| `04-proposals.jpg` | `/members/proposals` | `9894c82147fe9818ef3c677c0bf3684d17c2507bcfec12d961c92e6819dd189a` |
| `05-proposal-detail.jpg` | `/members/proposals/youtube-monitoring` | `f62750c58c12d910a7c00c52f1127e6a7d09885ee4d8d783c5e9de5a7a2eea76` |
| `06-earnings.jpg` | `/members/earnings`, signed in | `704135c52364c8d837236f7f3c0fafd7926235d01f3df7105c7cb5076f2a1136` |
| `07-admin-overview.jpg` | `/admin`, operator signed in | `b2314963354fa6ad1221dd0d073b674186ff332b91023ba0d2b364761511d44d` |
| `08-admin-review.jpg` | `/admin/review` | `5e941e2d30b6aae897254b03d763a630b08bbe013a0b891c69246a5fe10ea4ef` |
| `09-privacy.jpg` | `/members/privacy` | `52ef602f4a8f1226036f851335569b09ebc2e990e65c2d7eabca6f16342032b6` |

## Missing

- Phone screenshots at 390×844 (home, citation, earnings, admin review).
- Rehearsal notes and a recorded backup video: see `docs/demo-runbook.md` §7–§8.
  No rehearsal or recording has been done at the time of this commit.
- Written permission from Global Records for "Visele".
