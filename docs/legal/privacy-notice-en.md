# Quorum privacy notice (English)

Version: `privacy-2026-12-12` · Last updated: 12 December 2026

> **Status: draft for the hackathon prototype. Not reviewed by a lawyer.** The Romanian
> version at `/members/privacy` is the primary notice; this English page states the same
> facts. See [`review-checklist.md`](review-checklist.md) for what is still pending.

Quorum is a prototype that helps members of Romanian collective-management societies read
assembly agendas, understand how a policy affects them and prepare their own participation.
It does **not** cast votes, receive signed proxies or send data to societies, labels or
employers.

Contact for privacy requests: **privacy@quorum.example** (demonstration address, to be
replaced before beta).

## In short

You need a local account to use the member area: a name, the societies you belong to and your
consent to store your vote intentions and backings. We do not ask for a phone number, SMS
code, password or payment details. You can export your data and delete your account from the
account page without writing to us.

## What we collect, why, and for how long

| Data | Why | Legal basis (intended) | Retention |
| --- | --- | --- | --- |
| Chosen name, language, consent time and notice version | Identify you inside your own account; prove which notice you accepted | Contract / service (Art. 6(1)(b)) | Until you delete the account |
| Optional email address, email consent and suppression time | Send only the notification categories you tick | Consent (Art. 6(1)(a)) | Until you remove the address, opt out or delete the account |
| Societies, optional member number, membership status, verification time and rejection reason | Show the assemblies and documents relevant to you; record a verification decision | Contract / service (Art. 6(1)(b)) | Until you remove the society or delete the account |
| Membership proof file (PDF/JPEG/PNG) | Verify a membership you chose to prove | Explicit consent (Art. 6(1)(a)) | Deleted 30 days after the decision; only the decision and its date remain |
| Vote intentions per agenda item | Show you your own choice and count choices anonymously | Explicit consent for political-adjacent opinions (Art. 6(1)(a), Art. 9(2)(a)) | Until the assembly date + 30 days, or until you withdraw the intention / delete the account |
| Proposal backings and the “show my name” flag | Count support; show a name only if you choose it | Explicit consent (Art. 6(1)(a)) | Until you withdraw the backing or delete the account |
| Prepared proxy record: holder name and instructions | Let you prepare text that you print, sign and send yourself | Explicit consent (Art. 6(1)(a)) | Until the assembly date + 30 days, or until you delete the account |
| Local session (HttpOnly cookie) | Keep you signed in on this device without a password | Contract / service (Art. 6(1)(b)) | 30 days, or sign-out / account deletion |
| Push subscription (device endpoint and browser keys), notification preferences, quiet hours | Deliver device notifications you enable and respect your choices | Consent (Art. 6(1)(a)) | Until you disable push; a device not seen for 180 days is removed |
| Count of questions asked about documents | Limit abuse. The question text is **not** stored | Legitimate interest in abuse prevention (Art. 6(1)(f)) | 90 days |
| Which agenda items you opened (one row per item, first view) | Show what is new / already read | Legitimate interest (Art. 6(1)(f)) | 12 months |
| Technical deletion/export and admin audit log | Prove that an operation happened; security and accountability | Legal obligation / accountability and legitimate interest (Art. 6(1)(c), 6(1)(f)) | Kept; after 24 months the actor email and IP hash are anonymised |
| Technical error reports (browser and server) | Fix bugs. No user info, cookies, headers, bodies or query strings | Consent for browser reports; legitimate interest for server errors (Art. 6(1)(a), 6(1)(f)) | Up to 90 days in the error-reporting project |

We never store a raw IP address in the application database; the audit log keeps only a salted
hash. There is no phone OTP or SMS flow in the prototype.

## Political-adjacent opinions

Vote intentions and proxy instructions can reveal a political opinion. We treat them as a
special category and rely on your **explicit consent**, given by an unchecked box at sign-up
and by your action when you save an intention, a backing or a proxy record. You can withdraw
that consent at any time by deleting the intention/backing, removing the proxy record or
deleting your account. Withdrawal does not affect processing that happened before it.

## What we never do

- We do not vote for you, receive, sign or store signed proxies.
- We do not send your intentions, backings or proxy records to societies, labels or employers.
- We do not sell data, run analytics, load tracking pixels or show ads.
- We do not ask for your phone number in the prototype.
- We do not use your data to make automated decisions with legal effect.

## Where the data lives and who processes it

The application and database are intended to run in the **European Union**, on infrastructure
operated for Quorum. The production region and hosting provider still have to be confirmed
before beta; this notice will be updated when they are.

Possible processors/subprocessors, depending on which features are enabled:

| Provider / service | Purpose | Status and location |
| --- | --- | --- |
| Hosting provider | Application server and Postgres/PGlite database | To be confirmed; target EU region |
| Resend | Transactional email, only if email notifications are enabled and configured | US company; EU (Ireland) sending region intended. DPA not signed yet |
| Error-reporting service (Sentry-compatible endpoint configured by the operator) | Server and, after consent, browser error reports | Operator-configured; region and DPA to be confirmed |
| AI/LLM provider | Optional “ask the documents” answer generation, only if `LLM_API_URL` is configured | No provider is configured in the hackathon demo. If enabled, the question and public document excerpts are sent to the provider; DPA and EU residency to be confirmed |
| Browser push services (Google/Mozilla/Apple, depending on the browser) | Deliver web-push notifications you enabled | The browser vendor receives the push endpoint and an encrypted payload. Region depends on the browser vendor |

No provider will be enabled for real personal data before a DPA is signed and the transfer
position is confirmed. See [`dpa-checklist.md`](dpa-checklist.md).

## Cookies and local storage

Only essential cookies are used:

- `quorum_member` — the member session, HttpOnly, SameSite=Lax, 30 days;
- the administrator session cookies issued by Better Auth (prefix `quorum.`), only in the
  admin area.

There are no analytics, advertising or preference cookies. Browser error reporting is
**off** until you consent, and the consent flag is kept in local storage. Full detail:
[`cookie-policy.md`](cookie-policy.md).

## Your rights

You can:

- **access and export** everything we hold about you as a JSON file (`Descarcă datele mele`);
- **correct** your name, language and societies in the account page;
- **delete** your account, which removes your name, memberships, intentions, backings,
  prepared proxy records, sessions, notification settings and proof files;
- **withdraw consent** at any time (delete an intention, withdraw a backing, turn off email or
  push, or delete the account);
- **restrict or object** to processing based on legitimate interest;
- **complain** to the Romanian data-protection authority (ANSPDCP,
  [www.dataprotection.ro](https://www.dataprotection.ro)) or to your local authority.

Deletion leaves only anonymous numbers, pseudonymous audit references and shared public
content. See [`../retention.md`](../retention.md) for the full schedule.

## Changes

We will change the version string when the notice changes in a way that needs fresh consent.
The version you accepted is shown in your account and is stored with the consent timestamp.

## Prototype disclaimer

Quorum is a hackathon prototype. Assembly dates, documents and counts are demonstrative until
the official convener confirms them. This notice is written in plain language, but it is not a
substitute for legal advice; the legal review is still pending.
