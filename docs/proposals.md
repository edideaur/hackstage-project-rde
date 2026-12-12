# Member proposals and moderation

Members can put an idea in front of the other members without turning the board
into a place for defamation or spam. A proposal is written by a member, checked
by the Quorum team for accuracy and neutral wording, and only then published.

## Roles

- **Member** — any signed-in account. Can read published proposals, back one
  (`/api/member/backing`, only while `status = 'open'`), and report abusive or
  inaccurate wording.
- **Proposer** — a member with a verified membership (`membership.status =
  'verified'`) and an explicit grant in `proposer_grant`. An admin gives or
  revokes the grant from `/admin/proposals` → *Propunători*. The grant is
  audited, and it is checked again on every write. A member without a verified
  membership cannot receive the role.
- **Admin** — reviews the queue at `/admin/proposals`. Also sees reports and can
  grant/revoke the proposer role.

Loss of verification takes effect immediately: a proposer can only create or
submit a proposal for a society in which they are still verified. Existing open
proposals are not deleted.

## States

| Status | Visible where | Meaning |
| --- | --- | --- |
| `draft` | author only | Saved wording, not submitted. Editable by the author. |
| `pending_review` | author + admin queue | Submitted. The author cannot edit it while it is in review. |
| `open` | public | Approved and published. Members can back it; the threshold counter applies. |
| `closed` | public | Historical proposal. Backing is refused. |
| `rejected` | author + admin | The admin gave a reason. The author can rework and resubmit. |

Allowed moves: `draft → pending_review → open | rejected`,
`rejected → pending_review`, `open → rejected` (takedown after a report). Nothing
goes straight from `draft` to `open`.

Only `open` and `closed` are returned by `/api/proposals` and
`/api/proposal?id=…`, and only those statuses produce share metadata. A draft,
pending or rejected proposal returns 404 to the public API.

## Draft fields

The form asks for:

- **title** (8–140 characters);
- **society** — one where the author's membership is verified;
- **summary** (optional, 20–300 characters; derived from the requested action
  when left empty);
- **rationale** (50–3000 characters);
- **source links** (1–5 links, `http` or `https`, a real host name, no embedded
  credentials; at least one is required before submission);
- **requested action** (20–600 characters — the concrete thing the assembly is
  asked to do).

Text is trimmed and control characters are stripped. Nothing is public until an
admin approves it.

## Limits and rate limits

All limits live in `src/server/proposal-rules.ts`:

| Limit | Value |
| --- | --- |
| Active proposals per member (`draft`, `pending_review`, `open`) | 3 |
| New proposals per member per hour | 5 |
| Reports per member per hour | 10 |
| Source links | 5 |

Submitting a rejected proposal takes an active slot again. The hourly count is a
database count over the same `created_at` window used by the existing question
limit, so it needs no extra in-memory state and survives restarts.

## Moderation

`/admin/proposals` has three sections:

1. **Propuneri** — the queue, filtered by status. The admin sees the full text,
   the author, the submission time and the edit history, and can:
   - **edit the wording** with a mandatory note. Before/after values are stored
     in `proposal_edit` and shown to the author on their own proposal page;
   - **approve and publish** a `pending_review` proposal;
   - **reject** with a mandatory reason (10–1000 characters). The reason is
     visible only to the author, who can rework and resubmit.
2. **Propunători** — verified members; grant or revoke the role.
3. **Raportări** — open reports from members, with a button to resolve each one.

Moderation is about **accuracy and neutrality, not viewpoint**. The UI says this
explicitly. The admin cannot reject an idea because they disagree with it; they
can require verifiable sources and neutral wording.

### Neutrality check

The same Romanian phrase list used for generated summaries
(`checkNeutralityPhrases` in `src/server/summary-checks.ts`) runs over the
proposal title, summary, rationale and requested action. Recommendation,
vote-instruction and judgment language is flagged on the moderation card before
publication, and the flags present at approval time are stored in the audit
detail. The flag is a prompt to edit or reject the wording; the phrase list is
not a viewpoint classifier.

## Anonymity and privacy

- By default a published proposal shows **„Membru verificat”**.
- The author may opt in to showing their display name (`proposer_public`).
- Public payloads never contain phone numbers, email addresses, membership
  numbers or other contact data.
- The admin queue shows the author's name so the team can check verification;
  it is not part of the public page.
- Rejection reasons and admin edit history are returned only by
  `/api/member/my-proposals`, which requires the author's own session.

## Reports and abuse

Any signed-in member except the author can report one public proposal once, with
a 10–500 character reason. Reports are stored in `proposal_report`; the admin
list shows the proposal, reason and reporter. An admin can reject (take down) an
open proposal after review. A report is audited as `proposal.report` with a
hashed member reference, and resolving it is audited as
`proposal_report.resolve`.

## Audit

Every moderation and role action calls `logAudit()` in `src/server/audit.ts`:

- `proposal.edit`, `proposal.approve`, `proposal.reject`;
- `proposal.<action>_blocked` for refused transitions (for example approving a
  draft), so an operator mistake is visible;
- `proposer.grant`, `proposer.revoke`, `proposer.<action>_blocked`;
- `proposal.report` and `proposal_report.resolve`,
  `proposal_report.resolve_blocked`.

Rows carry the admin email (or `member-self` for the report), the object type
and id, before/after snapshots where applicable, and a salted hash of the client
address. `audit_log` is append-only.

## Demo data

The seeded proposal `youtube-monitoring` is sample data (`is_sample = true`),
keeps its „Demonstrativ” label, and does not claim to have been submitted to a
society. New member proposals are not sample rows.
