# DPIA screening

Status: **screening draft only. No DPIA has been completed and no decision has been taken.**
A lawyer/DPO must decide whether a DPIA is required, and if so, approve the assessment.
Nothing here is legal advice or a finding of compliance.

This screening applies Article 35 GDPR and the commonly used criteria from the Article 29
Working Party/EDPB guidance (WP248 rev.01), with additional product-specific questions. It
records facts and flags risks; it does not replace a full DPIA, a necessity/proportionality
assessment or consultation.

Read with [`records-of-processing.md`](records-of-processing.md),
[`data-minimisation-review.md`](data-minimisation-review.md),
[`dpa-template.md`](dpa-template.md), [`subprocessors.md`](subprocessors.md) and
[`review-checklist.md`](review-checklist.md).

## 1. Processing at a glance

| Item | Fact |
| --- | --- |
| Controller | Quorum project team — `[legal entity/address to be confirmed]` |
| Product | Prototype that helps members of Romanian collective-management societies read agendas, understand policies and prepare their own participation |
| Data subjects | Members and prospective members; admins; visitors; persons named in a proxy or proof file |
| Data | Chosen name, language, optional email, consent timestamp/version; society, optional member number, membership status/verifier/rejection; membership-proof file and metadata; vote intentions; proposal backings and named flag; prepared proxy (holder name, per-item instructions); session token hash; push endpoint/keys, preferences, quiet hours; agenda views; question counters; audit records; error reports |
| Special-category data | **Yes, potentially.** Vote intentions and proxy instructions can reveal a political opinion; membership of a society can be sensitive in context; proof files may contain identity or financial data the member did not redact |
| Recipients | Hosting, backups, Resend, error tracking, optional AI, browser push vendors, optional e-signature provider — **no DPA signed** |
| Transfers | Resend (US; Ireland intended), error tracking (unknown), optional AI (unknown), push (global) — **not assessed** |
| Retention | Short for opinions: assembly + 30 days; proof 30 days after decision; email queue 90 days; views 12 months; audit anonymised after 24 months; error reports up to 90 days (project setting to confirm) |
| Automated decisions | None with legal or similarly significant effect; membership verification is human; no scoring, profiling or advertising |
| Scale | Prototype; design can serve many societies, but no production scale or real member data yet |

## 2. Screening questions

Answer “yes” where the processing meets the criterion; “no” only with a reason.

| # | Criterion | Applies? | Facts / reasoning |
| --- | --- | --- | --- |
| 1 | Evaluation or scoring, including profiling or predicting behaviour | **No** | No scoring, risk rating, advertising profile or behavioural prediction. Membership verification is a human decision about a claim, not an automated evaluation of the person. |
| 2 | Automated decision-making with legal or similarly significant effect | **No** | No Art. 22 decision. A rejected membership claim can be reviewed by a human; the member can remove the claim. |
| 3 | Systematic monitoring of a publicly accessible area | **No** | No CCTV, tracking pixels, analytics, session recording or fingerprinting. Agenda views are first-view records to show “new/already read”, not a browsing history. |
| 4 | Sensitive data or data of a highly personal nature | **Yes** | Vote intentions and proxy instructions can reveal political opinions; membership proof can reveal society membership and may include identity/financial data. This is the main trigger. |
| 5 | Data processed on a large scale | **Unclear — decision needed** | The prototype is small, but the design supports many societies and members. “Large scale” depends on the number of data subjects, volume, duration and geographic extent. Counsel/DPO must set the threshold. |
| 6 | Matching or combining datasets | **Yes, limited** | The service combines society membership with opinions and assembly participation. It does not buy or enrich data from third parties. Small-group inference is a risk even without “matching” in the classic sense. |
| 7 | Data concerning vulnerable data subjects | **Unclear — decision needed** | Members of collective-management societies may include tenants, older people or people in a dependency relationship with a landlord or association. The product is not aimed at children. Assess whether the membership context creates a power imbalance. |
| 8 | Innovative use or new technological or organisational solution | **Yes, limited** | Optional LLM answer generation, optional e-signature hand-off and anonymous aggregation are newer uses. The core product is a document reader; the AI feature is off by default and no provider is configured. |
| 9 | Processing that prevents data subjects from exercising a right or using a service | **No** | Members can export and delete without writing to Quorum. No credit check, access denial or contract decision depends on the processing. |
| 10 | Cross-border transfers outside the EEA | **Yes, if enabled** | Resend is a US company (EU Ireland intended, not verified); the error-tracking endpoint’s region is unknown; optional AI and push may transfer. No transfer assessment is complete. |
| 11 | Systematic monitoring of behaviour or location | **No** | No location, device fingerprint, analytics or advertising. Error reporting is consent-gated in the browser and configured to exclude user data, cookies, headers, bodies and query strings. |
| 12 | Children’s data | **No known** | The service is not intended for children and does not ask for age. If a society member is a minor, the ordinary rules apply; do not add child-specific features without review. |

**Screening result: at least two criteria (sensitive data; matching/combining; optional
innovative tech; possible large scale; possible vulnerable subjects; transfers) are met or
unclear. A DPIA appears likely to be required before real member data is processed at
scale. The decision is pending — a lawyer/DPO must confirm it in writing.**

## 3. Risk register (screening level)

Ratings are provisional and must be revisited in a full DPIA. “Impact” is on members, not on
the project.

| # | Risk | Likelihood | Impact | Why it matters | Mitigations already designed | Gaps / next step |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Political-adjacent opinions exposed** — intentions, proxy instructions or voting preparation linked to a named member | Medium | High | Could lead to discrimination, retaliation, outing or pressure from a landlord, association or employer | Explicit consent at sign-up and on each action; RLS; no society/label/employer access; aggregate counts only; small-count suppression below 3; push payload excludes intentions; assembly + 30-day retention | Legal basis under Art. 9(2)(a) not confirmed; consent wording needs counsel; small-group inference remains; staff access needs a named list |
| 2 | **Membership proof contains more than membership** — ID, IBAN, address, signature | Medium | High | Identity/financial fraud or unnecessary exposure; proof may reveal society membership | Private storage with random keys; MIME/size validation; malware scan; admin-only route; 30-day deletion after decision; UI asks members to redact | Human reviewers see the file; no retention evidence yet; confirm access list and deletion sweep; consider an alternative verification that needs less data |
| 3 | **Small-group inference** — a small society makes an “anonymous” count identifiable | Medium | Medium–High | Aggregates can reveal how a few people voted or backed a proposal | Counts suppressed below 3; no named backers by default; no per-member view for societies | Threshold may be too low for very small societies; consider a higher threshold or no count for tiny groups; counsel/DPO decision |
| 4 | **Unauthorised access to member data** — stolen session/admin account, RLS bug, exposed proof route | Low–Medium | High | Full account, intentions or proof files could be read or changed | HttpOnly/SameSite cookies; hashed session tokens; RLS; admin 2FA; audit; private storage; rate limits | No penetration test evidence; backup/restore and key management not documented; incident procedure not tested |
| 5 | **Provider transfer or breach** — Resend, error tracking, AI, backups, push | Medium | Medium–High | Data leaves the EEA or a provider suffers a breach; no contractual remedy yet | Data minimisation; error-report configuration; email/push off unless configured; AI off by default | **No DPA signed; no TIA; regions unconfirmed.** Do not enable for real data |
| 6 | **Error reports contain personal data** — stack traces, file paths, request context | Low–Medium | Medium | Debug data can reveal member activity or infrastructure | Browser reporting consent-gated; data collection options off; no user/cookies/headers/bodies/query; 90-day target | Confirm the endpoint operator, region and project retention; test that a real error does not include member data |
| 7 | **Retention or deletion failure** — data kept too long, backup copy survives | Medium | Medium | The short retention is a key safeguard; a failed sweep or backup copy undermines it | Retention sweep at start-up and every 6 hours; proof sweep; account-delete cascade; audit anonymisation | Backups and restore are not documented; deletion from backups is unresolved; monitor sweep failures |
| 8 | **Account deletion leaves residual data** — anonymous counts, proposal text, audit hash, backups | High (by design) | Low–Medium | Members may expect “delete” to mean everything | Counts are anonymous; proposer set to NULL; audit keeps a pseudonymous hash; notice explains this | Lawyer must confirm the residue is acceptable; backup wording cannot promise erasure yet; test the actual response |
| 9 | **Optional AI sends question text to a provider** | Low (off by default) | Medium | A question may contain personal or political data; provider retention/training unknown | Feature off without `LLM_API_URL`; answer from public excerpts; no member id attached; budget/rate limit | DPA, EU residency, no-training and prompt retention not agreed; consider disabling for real data until reviewed |
| 10 | **Email or push metadata reveals membership/activity** | Low–Medium | Medium | An address or notification can reveal society or assembly interest to a provider or someone with device access | Opt-in only; category preferences; one-click unsubscribe; no intentions in push payload; queue purged after 90 days | Resend DPA/region and push vendor roles unconfirmed; assess before enabling |
| 11 | **Restriction/objection cannot be fully honoured** — no restriction flag | Medium | Medium | A member may be unable to limit processing while a request is assessed | Manual hold process in [`dsar-procedure.md`](dsar-procedure.md); email/push can be disabled; views can be deleted | Engineering control missing; counsel must decide the interim position and disclosure |
| 12 | **Admin or insider misuse** — support access to proof/intentions | Low–Medium | High | Insiders can see sensitive data | Admin auth with 2FA; audit; RLS; private file route; named reviewer | No documented access matrix, background checks or just-in-time access; add before real data |

## 4. Necessity and proportionality (screening notes)

- **Necessity:** the account, society, intention and proxy fields are the product. The
  optional email, member number, proof file, push and AI features are optional. Name is
  needed to recognise the account and prepare a proxy; it is not identity-verified.
- **Minimisation:** no phone/OTP, password, address, payment data, government ID, analytics
  or advertising. Question text is not stored. Agenda views keep one row per item. Raw IPs
  are not stored. Proof files are deleted 30 days after the decision.
- **Proportionality:** the main tension is collecting political-adjacent opinions to show a
  member their own choice and produce anonymous counts. The short retention and aggregate
  views reduce the impact, but the special-category condition and the small-group risk need
  a legal decision.
- **Transparency:** the notice describes the categories, purposes, retention and rights;
  the final wording, controller identity and provider list are still pending.
- **Rights:** export and deletion are self-service; rectification is in the account;
  restriction/objection are manual and incomplete.

## 5. Decision and next steps

**Decision: pending.** Do not record “DPIA not required” or “DPIA completed” without a
named reviewer, a date and a reasoned entry.

Recommended path:

1. Lawyer/DPO confirms the screening result and whether a DPIA is required under Art. 35(3)
   and the Romanian supervisory authority’s list.
2. If required, complete a DPIA before real member data is processed at scale. Include:
   systematic description of the processing and purposes; necessity/proportionality;
   risks to rights and freedoms; measures and safeguards; DPO advice; views of data
   subjects where appropriate.
3. If residual risk remains high after mitigation, consider prior consultation with ANSPDCP
   under Art. 36 before processing.
4. Record the decision, reviewer, date and review triggers in this file and in
   [`review-checklist.md`](review-checklist.md).
5. Re-run the screening when a feature, provider, data field, retention period or scale
   changes — especially if AI, push, email, e-signature or real proof files are enabled.

## 6. Questions for counsel / DPO

1. Is a DPIA required on these facts? Which criterion/criteria decide it?
2. Is explicit consent under Art. 9(2)(a) sufficient for vote intentions and proxy
   instructions, and is the current wording specific enough?
3. Does membership-proof processing reveal special-category data, and what is the lawful
   condition?
4. What scale threshold applies to this prototype, and does the design’s potential scale
   count even before launch?
5. Are members of collective-management societies a vulnerable group in this context?
6. Is the small-count suppression threshold (below 3) adequate, or should small societies
   see no counts?
7. Are the retention periods necessary and proportionate, especially assembly + 30 days and
   the 24-month audit pseudonymisation?
8. Is the residual data after account deletion acceptable, including anonymous counts,
   proposal text and pseudonymous audit entries?
9. Are the error-reporting and AI configurations sufficient to avoid special-category data
   leaving the app?
10. Does any residual high risk require prior consultation with ANSPDCP under Art. 36?
11. Is a DPO required, and who should provide the DPO advice?
12. What evidence must be kept to show the DPIA was reviewed and updated?

## 7. Review record

| Date | Reviewer | Role | Decision | Scope / notes | Next review |
| --- | --- | --- | --- | --- | --- |
| — | — | — | **Pending** | Screening only | — |

Do not add a name or a decision until the review actually happened.
