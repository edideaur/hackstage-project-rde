# Web push notifications (EDI-50)

Phone push is the main re-engagement channel for artists. Members opt in on `/members/push`,
choose which notification types they want and set quiet hours. The server sends encrypted Web
Push messages (VAPID) through the browser vendor's push service.

## Configuration

Generate a VAPID key pair once per environment and keep the private key secret:

```sh
bunx web-push generate-vapid-keys --json
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | yes | Shared with browsers through `GET /api/push/public-key`. |
| `VAPID_PRIVATE_KEY` | yes | Signs push requests. Never commit it or expose it to the client. |
| `VAPID_SUBJECT` | yes | Contact for push services, `mailto:you@example.com` or an `https:` URL. |
| `PUSH_EXTRA_ENDPOINT_HOSTS` | no | Comma-separated extra push-service host suffixes to accept. |

Without all three `VAPID_*` variables the feature reports `enabled: false`, the settings page says
notifications are not available and the subscription endpoint answers 503. Do not rotate the
public key casually: existing subscriptions are bound to it and stop working (members re-enable them).

Subscription endpoints come from the client, so the server only accepts `https` endpoints on known
push services (`fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.push.apple.com`,
`*.notify.windows.com`) to avoid being used as an SSRF proxy.

## Data model

- `push_subscription`: one row per browser/device (`endpoint` is unique, plus `p256dh`, `auth`,
  `user_agent`, `last_seen_at`). Deleted with the member; capped at 10 devices per member.
  Registering an endpoint already stored for another member moves it to the current member.
- `push_preference`: `(member_id, type, enabled)`. A missing row means enabled.
- `push_quiet_hours`: one row per member, local `HH:MM` start/end and an IANA timezone.
  The window is `[start, end)` and may wrap midnight (`22:00` to `08:00`).

Types: `assembly_announced`, `deadline_reminder`, `summary_published`, `proposal_milestone`.

## Sending (for the notification triggers)

```ts
import {sendToMember} from './src/server/push';

const result = await sendToMember(memberId, 'summary_published', {
  title: 'Rezumat nou',
  body: 'Agenda adunării UPFR are rezumatele gata.',
  url: '/members/assemblies/<id>', // must be under /members, anything else becomes /members
  tag: 'summary-<assemblyId>',     // same tag replaces the earlier notification
});
// {sent, removed, failed, skipped?, retryAfter?}
```

`sendToMember` skips switched-off types and quiet hours (`skipped: 'disabled' | 'quiet_hours'`,
with `retryAfter` set to the end of the quiet window so a scheduler can retry), deletes
subscriptions that answer 404/410, keeps them on other errors and never throws for delivery
problems. `ignoreQuietHours: true` bypasses quiet hours but never a switched-off type. Do not put
private data (vote intentions, names) in a payload: it passes through the vendor's push service.

Manual check against a real device: sign in on the device, enable notifications, then run
(with the `VAPID_*` variables set and the server stopped if it uses a PGlite directory):

```sh
bun run push:test <memberId> [type]
```

## API

- `GET /api/push/public-key` returns `{enabled, publicKey}` (public).
- `POST /api/member/push/subscription` stores or refreshes `PushSubscription.toJSON()`. Idempotent.
- `DELETE /api/member/push/subscription?endpoint=...` removes the caller's own subscription.
- `GET`/`PUT /api/member/push/preferences` read and update `{types: {<type>: boolean}, quietHours: {enabled, start, end, timezone}}`.

All `/api/member/push/*` routes need the member session cookie (401 otherwise).

## Behaviour notes

- The browser permission prompt only appears after a click on "Activează notificările" on `/members/push`, never on load.
- Disabling, signing out and deleting the account all unsubscribe the browser and delete the server row,
  so a shared phone stops receiving the previous member's notifications.
- The service worker (`public/sw.js`) always shows a notification for each push (iOS and Chrome
  require it) and opens only paths under `/members` on click.
- The app registers the service worker only off `localhost`; the push page registers it itself when
  needed so it can be tested locally. Browsers need HTTPS for push, except on `localhost`.

## Testing on real devices (not automated)

Both need the app served over HTTPS (for example a staging deploy or a tunnel such as `cloudflared`),
with VAPID keys configured.

### Android Chrome
1. Open the site in Chrome, sign in, optionally install it (menu, "Install app").
2. Go to `/members/push`, tap "Activează notificările" and allow the prompt.
3. Run `bun run push:test <memberId>`; a notification should arrive, also with the screen locked.
4. Tap it: the app should open `/members/push`.
5. Turn on quiet hours covering the current time and send again: nothing should arrive.
6. Disable on the page, or sign out, and confirm the `push_subscription` row is gone.
7. Deny the prompt once and check the page explains how to unblock it in site settings.

### iOS Safari (installed PWA, iOS 16.4+)
1. Open the site in Safari, Share, "Add to Home Screen". Web push does not work in a normal Safari tab;
   the page shows install instructions there.
2. Open Quorum from the Home Screen icon, sign in, go to `/members/push` and tap the enable button.
3. Allow notifications, then run `bun run push:test <memberId>` and expect a notification.
4. Verify tapping opens the app, and that removing the app or turning notifications off in iOS Settings
   leads to a 404/410 on the next send and the row being cleaned up.

## Privacy

- We store the push endpoint and keys, an abbreviated user agent and the last time the device was seen,
  tied to the member id, only while the member keeps notifications on.
- Messages are end-to-end encrypted to the device, but the push vendor (Google, Mozilla, Apple, Microsoft)
  sees the metadata (endpoint, time, size). Notification text should stay generic.
- Members can disable at any time; deleting the account removes all push rows.
- The privacy page copy should mention push once this ships beyond the prototype.
