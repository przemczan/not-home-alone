# 0005: Web push

Web push is built: VAPID keys derived from the secret key, one subscription
per session, a queue that sends each notification to every device of its
recipient, and a service worker that shows it.

- **Status:** agreed, 2026-12-13, in [Web push](/tasks/c8365be1-660d-4256-b2f0-a903752ae3aa).

## Context

[0001](0001-notifications-domain.md) chose web push as the second channel, and
[0004](0004-delivery-as-built.md) left a channel list and a gate for it. Push
needs a server key pair, a subscription per device, and a sender that never
holds up an API answer. A push service is a third party, and a lock screen is
seen by others.

## Decision

**VAPID keys come from `secret.key` and are stored nowhere.**

- `SecretKeyPurpose` in `platform/sealed-box.ts` has a new purpose, `"vapid"`.
  HKDF-SHA256 gives 32 bytes, used as the P-256 private scalar through
  `createECDH("prime256v1").setPrivateKey`. A value that isn't a valid scalar
  is derived again with a counter.
- The VAPID `sub` is the instance origin. Push services want it to be https; on
  a plain-http origin, such as local development, the pushes fail and are
  logged.
- `secret.key` is in every archive
  ([installation 0008](../../installation/decisions/0008-secret-key-in-archives.md)),
  so a restore keeps the key pair. A new `secret.key` makes every
  subscription invalid, and the web app subscribes again when it reconciles
  after sign-in.

**The library** is `web-push` 3.6.7, pinned exactly: the reference for RFC 8291
and 8292, with no install scripts. It sits behind a `PushSender` port, so tests
never reach the network. The adapter maps each answer to `sent`, `gone` or
`failed`, with a 10 second timeout.

**One subscription per device means one per session.**
`push_subscriptions.session_id` and `endpoint` are both UNIQUE.

- Subscribing again from a session replaces its row.
- An endpoint already known from another session moves to the caller's session
  and member.

**Lifecycle.**

- A subscription ends with its session, through `SessionEndedHook`: sign-out,
  ending sessions, timeouts (swept hourly), password change, disabling,
  `reset-admin` and removal.
- An hourly chore, "orphaned push subscriptions", deletes rows whose session no
  longer exists. The `ActiveSessionIds` port, which the server binds to
  accounts, lists the live ones.
- Removing a member deletes their rows in the removal's transaction
  (`deleteMemberData`).
- The `reset-admin` server command's own process removes the sessions'
  subscriptions too, and waits for its alerts' pushes before it exits.

**Not offered on a shared device.** Subscribing from one answers 409
`push-not-on-shared-device`
([accounts 0007](../../accounts-and-access/decisions/0007-shared-devices.md)).
Push text would show on a lock screen others see.

**The endpoint is checked, so the server can't be pointed anywhere.**

- It must be `https:`, on the default port, on `fcm.googleapis.com`,
  `*.push.services.mozilla.com`, `*.push.apple.com` or `*.notify.windows.com`.
  Anything else is 422 `push-service-not-allowed`. The list is in
  `push-endpoint.ts`.
- The keys are checked: `p256dh` is a 65-byte uncompressed point and `auth` is
  16 bytes. Anything else is 422 `validation-failed`.

**Delivery.** `WebPushChannel` (key `web-push`) queues and returns at once.

- The queue is in the process, runs 4 pushes at a time and holds 1000. Once
  full, the oldest waiting push is dropped and logged.
- It skips disabled members and members with no subscription, and sends to
  every device of the others.
- The text is rendered on the server in the recipient's language, with i18next
  from the same translations as the web app. The title is cut to 120
  characters and the body to 240.
- The payload is JSON, encrypted `aes128gcm`: `{ v: 1, id, title, body, link,
  tag }`. `tag` is `${namespace}:${itemId}` when there is an item, else the
  id, so a newer push about an item replaces the older. `link` falls back to
  `/notifications`.
- TTL is 6 hours: a stale reminder isn't shown hours later, and the in-app list
  keeps it. Urgency is high.
- Answers: 404 or 410 deletes the row, 2xx sets `last_sent_at`, anything else
  is logged at warn and not retried.

**The service worker.**

- It shows every push.
- Tapping a notification marks it read (`PUT` mark-one-read) and opens its item
  in an open window, by `postMessage` with `open-link`, or in a new one.
- A link must be a same-origin path, else `/notifications`.
- On `pushsubscriptionchange` it subscribes again.
- A payload it can't read shows a generic title, "New notification" or
  "Nowe powiadomienie" by the browser's language.
- It imports nothing from the app, so the build keeps it one file: the paths and
  the request header it sends are constants that `pwa/push.test.ts` checks
  against the contracts.
- No `badge`: the app has no monochrome badge image yet, and a full-colour icon
  shows as a blank shape on Android.

**The web app** (`apps/web/src/shell/push-device.ts`) asks permission inside
the click, subscribes with `userVisibleOnly`, then sends the subscription. On
every load while signed in it reconciles. When the browser's subscription and
the server's for this session differ, both are dropped, so the page never
shows push on for a device that gets none. One made with another key is
subscribed again. Turning on, turning off and reconciling run one at a time, so
a reconcile never drops a subscription a turn-on is still sending. Signing out
unsubscribes locally, best effort.

**Routes**, all `access: "member"`:

- `GET /api/v1/notifications/push`: the VAPID public key, whether the session
  is a shared device, and the session's subscription, if any;
- `PUT /api/v1/notifications/push/subscription`: subscribe or replace;
- `DELETE /api/v1/notifications/push/subscription`.

**The page.** Account › Notifications (`/account/notifications`) has a section
"Push on this device". The settings Task adds its sections to the same page.

## Reasons

- Derived keys add no secret to back up, and an archive restores with them.
- A device belongs to a session, so signing out, timing out or removal leaves
  no subscription behind that could push to a stranger.
- A fixed list of push services keeps the server from sending requests to
  wherever a member points it.
- A queue keeps a slow push service from delaying an API answer or the other
  channels.
- A short TTL and a tag per item keep a phone from showing old or doubled
  reminders.

## Alternatives rejected

- **A stored key pair:** one more secret to back up, and a restore without it
  would silently stop every push.
- **A subscription per member:** a device belongs to a session, and a member's
  sign-out on one device would have to leave the others alone.
- **Retrying a refused push:** the in-app list still holds the notification,
  and a late push misleads.
