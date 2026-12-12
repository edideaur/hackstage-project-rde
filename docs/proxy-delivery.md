# Proxy delivery tracking (EDI-46)

The member prepares a proxy, signs it and sends it to the holder themselves. Quorum
records only the agreed delivery states so the member can see what happened. It never
receives or stores the signed proxy, and it never becomes a proxy holder or an
intermediary.

## The agreed model

One row per prepared proxy (`proxy_delivery`, keyed by `proxy_form_id`) follows:

```
prepared -> sent_by_member -> holder_confirmed
                          \-> expired
```

| State | Meaning | Who sets it |
| --- | --- | --- |
| `prepared` | A proxy form exists in the member's account. Nothing has been sent yet. | The member, by saving the form. |
| `sent_by_member` | The member says they signed and sent the proxy to the holder. | The member, with **„Am trimis procura”**. Self-reported, timestamped. |
| `holder_confirmed` | The holder used a one-time link and said they were designated. | The holder, on the public confirmation page. Self-reported, timestamped. |
| `expired` | The assembly/proxy deadline passed before holder confirmation. | The server, lazily on read and on token use. |

`expires_at` is fixed from `assembly.proxy_deadline`, falling back to `assembly.date`.
Nothing in this flow extends past the society's own deadline.

A confirmation link can only be created after the member marks the proxy as sent. This
keeps the order honest: the holder cannot confirm a proxy the member has not said they
sent. Creating a new link invalidates the previous one.

## What is stored

`proxy_delivery` stores only:

- the prepared form id, member id and assembly id;
- the state;
- `prepared_at`, `sent_at`, `confirmed_at`, `expires_at`;
- the holder display name already written by the member in `proxy_form` (joined, not
  copied);
- `token_hash`, `token_created_at`, `token_expires_at`, `token_used_at`;
- `confirmation_method` (`holder_token`).

It does **not** store the signed proxy, a PDF, a scan or photo, a signature image, a CNP,
an ID number, a holder phone/email/address, a raw confirmation token, an IP address or a
user-agent. The table has no file/bytea column and no column for identity or contact data.

The holder's confirmation page also shows no member contact data. It shows the assembly,
society, date, deadline and the holder display name the member already wrote.

## What is and is not claimed

Quorum claims only this:

- a member prepared a form in their own account;
- the member marked it as sent (self-report);
- a holder used the one-time link and confirmed being designated (self-report).

Quorum does **not** claim that it delivered, received, holds, transmits, verifies or
submitted a proxy. It does not verify the holder's identity or that the signed original
reached the society. Copy on the member page, the confirmation page and the report says
so explicitly. The words „depus” or „submitted” are not used for a proxy Quorum did not
receive.

## Token security

- The token is 32 random bytes encoded as base64url (256 bits), generated server-side.
- Only `sha256(token)` is stored. A database read cannot replay the link.
- The raw token is returned once, when the member creates the link. The member page does
  not fetch it again; losing it means creating a new link, which invalidates the old one.
- The token is limited to the assembly/proxy deadline and can be used once. A conditional
  `UPDATE ... WHERE token_used_at IS NULL AND expires_at > now()` makes the confirmation
  atomic, so two simultaneous requests cannot both win.
- Failed attempts are rate-limited in memory per token (10 attempts / 10 minutes).
  Unknown tokens get the same generic Romanian error and never expose member or holder
  data. Used and expired real tokens get a clear Romanian message; both are already dead.
- The public confirmation route requires no login and sets `Cache-Control: no-store`.
- Audit rows are written for `proxy.sent`, `proxy.holder_token.created` and
  `proxy.holder_confirmed`. They contain the assembly id and timestamps, a short hash of
  the prepared-form id, and no holder name, member name, raw token or contact data.

## Retention and deletion

- The delivery row is deleted by `ON DELETE CASCADE` when the member account is deleted,
  when the assembly is deleted, and when the underlying `proxy_form` row is deleted by
  the existing retention sweep (assembly date + 30 days, `RETENTION_PROXY_GRACE_DAYS`).
- Lapsed rows become `expired` at read time; the token hash is kept only so an expired
  link gets the clear „a expirat” message. It cannot be used.
- Audit rows follow the existing audit retention: actor and IP hash anonymised after the
  configured period; the event itself stays for accountability.

## Report

`/api/report` adds two aggregate counts per assembly, with the same below-3 suppression:

- **Procuri trimise** — `sent_at IS NOT NULL` (self-reported by the member);
- **Confirmări de la mandatar** — `confirmed_at IS NOT NULL` (self-reported by the holder).

Neither exposes member names, holder names, instructions or per-proxy rows. The
methodology document is version 1.1 and marks both as self-reported.

## Society-facing explanation

A society can be told:

> Quorum helps a member prepare the text of a proxy, sign and send it themselves, and
> optionally share a one-time link so the holder can say they were designated. Quorum
> never receives the signed document and is not a proxy holder, agent or intermediary.
> The counts are self-reported preparation and confirmation signals, not proof of
> delivery or validity. The society's own rules, deadline and official form remain the
> only authority.

## Why Quorum never becomes a proxy holder

Holding proxies creates duties, liability and a power of attorney that the product does
not need. It would also require collecting and securing the signed documents and holder
contact data. This model routes the document member → holder, outside Quorum. Quorum
keeps only the state the member and holder choose to report, so it cannot act as, or be
mistaken for, a proxy holder or an intermediary.
