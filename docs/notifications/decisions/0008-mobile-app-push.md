# 0008: Mobile app push is web push to UnifiedPush, with an APNs relay for iOS later

The Android app receives push through UnifiedPush in both builds; the Play
build also embeds UnifiedPush's FCM distributor. Each family's server sends to
it with the web push sender of [0005](0005-web-push.md), so Android needs no
relay. iOS, later, goes through a small stateless relay the publisher runs.

- **Status:** agreed, 2026-12-15, in [Decide how push notifications reach the mobile app](/tasks/b29f3db7-7fe6-4dd7-a502-0e6b548deaad). The server side is built: see [the spec](../spec.md#the-mobile-apps-push), and its [push payload](../spec.md#push-payload).

## Context

Apple's and Google's push services take sends only with the app publisher's
keys, but every family runs its own server. The F-Droid build may contain no
Google libraries ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
The research ([mobile-push-delivery.md](../research/mobile-push-delivery.md))
found that FCM accepts RFC 8030 web push signed with the sender's own VAPID
key. UnifiedPush's embedded FCM distributor uses this, and the server already
signs with VAPID. APNs has no such route. Store apps like Nextcloud, Element
and Mattermost push through a relay their publisher runs.

## Decision

**Android: UnifiedPush in both builds, no relay.**

- Both builds use the free UnifiedPush connector, in common Android code. It
  makes the RFC 8291 keys on the phone and decrypts each push.
- The `play` build also embeds UnifiedPush's FCM distributor, in
  `androidApp/src/play/` only. The app uses a distributor the member has
  installed (ntfy, NextPush and the like) when there is one, and the embedded
  one otherwise. Its endpoint is `https://fcm.googleapis.com/fcm/send/<token>`.
- The `fdroid` build has no Google code. With no distributor installed, the
  app says push needs one, names ntfy, and works without push: the in-app list,
  and live updates while open.
- The app registers with the instance's VAPID public key from
  `GET /api/v1/notifications/push`, the same key the web app uses.

**What a push carries: content encrypted end to end per device.**

- The payload is web push's `{ v, id, title, body, link, tag }`, rendered in
  the member's language and encrypted `aes128gcm` to the device's keys. Title
  and body keep 0005's limits, so it stays well under the 4 KB of FCM and
  APNs.
- Google, Apple, a distributor's push server (ntfy.sh, a family's own) and the
  publisher's relay see only the ciphertext, its size, its time, the endpoint
  and the VAPID JWT, whose `sub` is the instance origin. Never text, member
  names or item ids.
- The app shows the push as it comes. When opened, it refreshes from the
  server, so a push it missed is still in the in-app list.

**One newer push per item replaces the older.**

- On the phone, `tag` is the Android notification tag, so a newer push about
  an item replaces the shown one, as on the web.
- The sender also sets RFC 8030 `Topic` to the SHA-256 of the tag, cut to 24
  bytes and base64url-encoded (32 characters), on every push. Browser pushes
  get it too. A push service that honours it keeps only the newest waiting
  push per item.

**Server side: the same channel, table and sender.**

- `push_subscriptions` gains `kind`: `browser` or `mobile-app`. The server
  sets it from the session: a session the mobile app signed in with
  ([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md))
  is `mobile-app`, a cookie session `browser`. The routes, the payload and the
  keys' checks are 0005's.
- `WebPushChannel` (key `web-push`) sends to every row of a recipient,
  whatever its kind, with the same queue, TTL of 6 hours, high urgency,
  10 second timeout, and the same handling of 404 and 410.
- The app reconciles its registration on every start while signed in, as the
  web app does on every load, and drops it locally on sign-out.

**Endpoints: the fixed list for browsers, a guarded check for the app.**

- A `browser` endpoint must be on 0005's list, as now.
- A `mobile-app` endpoint may be on the list (FCM, and the APNs relay later),
  or any other host, checked so the server can't be aimed inside a network:
  - `https:` only, on the default port, with no user or password in the URL,
    as for the list;
  - the host is resolved once, and every address must be public: no loopback,
    private, link-local, CGNAT (100.64.0.0/10), unique-local or multicast
    address, IPv4-mapped forms included. The request connects to the address
    checked, so a second lookup can't swap it;
  - checked when subscribing (422 `push-service-not-allowed`) and again on
    every send, where a refused address counts as `failed`;
  - redirects aren't followed, the timeout is 10 seconds, and the answer's
    body is never read past its status.
- A family's own ntfy or NextPush must therefore be reachable at a public
  address. ntfy.sh works for everyone.

**Settings per type and quiet hours ([0003](0003-quiet-hours-and-settings.md),
[0007](0007-settings-as-built.md)).** The app's push goes through the same
channel, so the same gate applies: each type's push switch covers browsers
and phones alike, and nothing is pushed in quiet hours. There is no switch per
device.

**One registration per session, as in 0005.**

- A native session is a bearer session on the same server-side sessions
  ([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).
  Its registration is its row: `session_id` and `endpoint` stay UNIQUE.
- The registration ends with its session, through `SessionEndedHook`. The
  hourly orphan chore and removing a member delete it, as with a browser's.
- It is refused on a shared device with 409 `push-not-on-shared-device`
  ([accounts 0007](../../accounts-and-access/decisions/0007-shared-devices.md)).

**iOS, later: a relay that looks like a web push endpoint.**

- The publisher runs a small relay and pays for it (the Apple Developer
  Program and a small host), free to every family. Nothing is spent until the
  user confirms the iOS Initiative.
- The iOS app's endpoint is a URL on the relay that carries the APNs device
  token and the instance's VAPID public key. Each family's server sends to it
  with the same RFC 8291 and VAPID sender. The relay's host joins the fixed
  list.
- The relay forwards to APNs only a push whose VAPID JWT is signed by the key
  in its URL and has the relay's own origin as `aud`. It sends the ciphertext as data with
  `mutable-content: 1` and a placeholder text. The app's Notification Service
  Extension decrypts it with keys the app keeps in its keychain, and falls
  back to the placeholder if it can't.
- The relay is stateless: no accounts, no stored tokens, nothing logged
  beyond counts. It rate-limits per device token, answering 429 past the
  limit, which the server logs as `failed`. APNs' "unregistered" becomes 410,
  so the row is deleted.
- If the relay goes away, iOS loses push with the app closed, and keeps the
  in-app list and live updates. Android doesn't depend on it.

**Self-hosting.**

- Push needs only outbound https from the server. The phone needn't reach
  the server when a push is sent, which matters for a family behind Tailscale
  ([installation 0010](../../installation/decisions/0010-outside-access.md)).
  Push still needs an https origin for VAPID, as in 0005.
- There is no FCM key at all. The APNs `.p8` key lives only on the relay's
  host, held like the release keys
  ([installation 0013](../../installation/decisions/0013-release-signing.md)):
  the maintainer holds it, with a backup offline. A family's server never
  holds a publisher key.

## Reasons

- Android costs nothing to run and has no single point of failure. It reuses
  the built sender, payload, VAPID key, gate and lifecycle of 0005.
- Content encrypted per device keeps every party between server and phone
  blind. It also shows the push when the phone can't reach the server, with no
  extra request per push.
- A relay shaped as a web push endpoint keeps one channel on the server, so
  iOS adds a host to a list, not a second sender.
- Resolving and pinning the address keeps the SSRF guard the fixed list gave,
  while ntfy, NextPush and self-hosted distributors still work.

## Alternatives rejected

- **A publisher relay for FCM in the Play build:** a service to run, pay for
  and rate-limit, when FCM already takes web push signed with the server's own
  key.
- **UnifiedPush only, without the embedded FCM distributor:** every Play
  member would have to install a distributor before push works.
- **A bare wake-up the app fetches with its bearer token:** fails when the
  phone can't reach the server at that moment, and costs a request and a wake
  per push, for no privacy gain over ciphertext.
- **A table of its own for app registrations:** same shape, same lifecycle,
  same sender; a `kind` column is enough.
- **A second channel for native push:** two senders and two queues for the
  same request.
- **Letting an admin allow internal hosts:** one more setting and a way around
  the SSRF guard; a family can use ntfy.sh or put its distributor at a public
  address.
- **The live-updates socket in a foreground service:** a permanent
  notification and battery drain, and it works only where the phone reaches
  the server.
- **No iOS push:** the iOS app would fall short of web push on iOS.
