# Mobile push delivery

How push could reach the native app from a self-hosted server: FCM, APNs,
UnifiedPush, how other self-hosted products relay push, and what web push
already gives us. Researched 2026-12-15 for
[0008](../decisions/0008-mobile-app-push.md).

## FCM (Android, Google)

- **Sending needs the publisher's project.** The HTTP v1 API takes an OAuth 2
  token minted from a service-account key of the app's Firebase project, scope
  `firebase.messaging`. The legacy server-key API shut down from July 2024
  ([migrate to v1][fcm-v1], [auth][fcm-auth]). An app's FCM token only works
  with its own project, so a family's server can't use the v1 API for the
  store app without the publisher's key.
- **Message kinds.** A notification message is shown by the system; a data
  message wakes the app, which shows what it likes. Both carry at most 4096
  bytes, keys and values counted ([message types][fcm-types]).
- **TTL and priority.** TTL is set per message (`"ttl": "4500s"`). High
  priority is delivered at once even in Doze and is meant for time-sensitive,
  user-visible messages; normal is the default for data messages
  ([about FCM messages][fcm-about]).
- **FCM also takes web push.** FCM accepts RFC 8030 web push requests on
  `https://fcm.googleapis.com/fcm/send/<token>`, the host Chrome already uses,
  as long as they carry a VAPID signature (RFC 8292). Google documents this
  poorly; UnifiedPush documents and relies on it
  ([push for decentralized services][up-decentral],
  [embedded FCM distributor][up-efcm]). A server with VAPID then needs no key
  of the publisher's.

## APNs (iOS, Apple)

- **Sending needs the publisher's key.** Token-based auth signs an ES256 JWT
  with the team's `.p8` key, key id in the header and team id as issuer,
  refreshed hourly; `apns-topic` must be the app's bundle id
  ([token-based connection][apns-token]). There is no web push route into a
  native iOS app, so every APNs push for the store app goes through something
  holding that key.
- **Payload:** at most 4 KB ([communicating with APNs][apns-archive]).
- **Decrypting on the phone.** With `mutable-content: 1` the app's
  Notification Service Extension gets the push before it is shown and may
  replace its text, such as by decrypting it; if it runs out of time, the
  placeholder text is shown ([modifying content][apns-nse]).

## How other self-hosted products do it

| Product | What the relay sees | Who runs and pays | How an instance is known |
| --- | --- | --- | --- |
| [Nextcloud push proxy][nc-push] | content encrypted per device, signed by the server, re-signed by the proxy | Nextcloud GmbH, free; enterprise branding runs its own | none; devices register with the proxy |
| [Matrix Sygnal][sygnal] | with `event_id_only`, event and room ids and counts; else sender and text | the app's publisher (Element); no contract with homeserver operators | none; the pusher URL is the gateway |
| [Mattermost HPNS][mm-hpns] | with ID-only push, a message id; the app fetches the text | Mattermost, for paying plans only | licence; others run their own proxy and app build |
| [Rocket.Chat gateway][rc-push] | the notification text | Rocket.Chat; a free monthly quota per workspace, more on paid plans | Cloud registration of the workspace |
| [Home Assistant][ha-push] | the notification text | Nabu Casa, free; 500 pushes per device per day, then 429 | a push token per device |

Patterns:

- Every store app's push goes through a relay its publisher runs, because only
  the publisher holds the FCM and APNs keys. Running your own means building
  your own app.
- The privacy-minded ones send either an id (Sygnal, Mattermost) or content
  encrypted per device (Nextcloud). An id needs the phone to reach the server
  at that moment; encrypted content doesn't.
- Free relays cap use per device or per instance; paid ones tie use to a
  licence.
- Nextcloud and Element also offer UnifiedPush on Android, so the relay is a
  fallback there ([Nextcloud privacy][nc-privacy],
  [Element UnifiedPush][element-up]).

## UnifiedPush

- **How it works.** A distributor app on the phone keeps one connection to a
  push server and gives each app a URL. The app's server POSTs to that URL;
  the distributor wakes the app by broadcast ([F-Droid introduction][fd-up]).
- **Encryption, as web push.** The Android connector generates RFC 8291 keys
  at registration and decrypts incoming messages itself; the registration the
  app sends its server is a push URL, a public key and an auth secret, the
  same shape as a browser's subscription. The app may pass its server's VAPID
  public key at registration; some distributors refuse one without it
  (`VAPID_REQUIRED`) ([developer introduction][up-intro],
  [Android spec][up-android]).
- **Distributors.**
  - [ntfy][fd-up]: the usual default; a family can use ntfy.sh or run its own.
  - NextPush: an app on a family's existing Nextcloud.
  - Sunup: uses Mozilla's autopush servers ([five years][up-5y]).
  - The **embedded FCM distributor**: a library inside the app, used when no
    distributor is installed and Play Services are; it registers with FCM and
    hands out an `fcm.googleapis.com/fcm/send/<token>` URL. With VAPID the
    server pushes there directly, no gateway
    ([embedded FCM distributor][up-efcm]). It needs Play Services at run time.
- **F-Droid.** F-Droid accepts no proprietary libraries, FCM included, and
  flags apps depending on non-free network services
  ([anti-features][fd-af]; [mobile-app f-droid.md](../../mobile-app/research/f-droid.md)).
  The UnifiedPush connector is free; anything reaching FCM stays in the `play`
  flavor ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
- **The cost to the member.** Without the embedded FCM distributor, a member
  must install a distributor such as ntfy and keep it running; that is one
  more app and, for ntfy, a persistent connection.
- **Endpoints are arbitrary https URLs**: on ntfy.sh, a family's own ntfy or
  Nextcloud, or FCM.

## What web push (0005) already gives

- **The sender.** `web-push` 3.6.7 does RFC 8291 `aes128gcm` and RFC 8292
  VAPID; a UnifiedPush registration is sent to exactly as a browser's
  subscription is ([0005](../decisions/0005-web-push.md)).
- **The payload.** `{ v, id, title, body, link, tag }`, at most 120 + 240
  characters of text, fits FCM's 4096 bytes and APNs' 4 KB once encrypted.
- **The VAPID key,** derived from `secret.key`, is what the app passes to its
  distributor, and what FCM checks on its web push endpoint.
- **The allow-list** in
  `apps/server/src/platform/notifications/web-push/push-endpoint.ts` takes
  `fcm.googleapis.com`, so the embedded FCM distributor's URLs pass as they
  are. ntfy or NextPush URLs don't: they may be any host, including one inside
  the family's network. Letting a member name any URL would let them make the
  server send requests to internal addresses (SSRF), so they need their own
  check.

[fcm-v1]: https://firebase.google.com/docs/cloud-messaging/migrate-v1
[fcm-auth]: https://firebase.google.com/docs/cloud-messaging/auth-server
[fcm-types]: https://firebase.google.com/docs/cloud-messaging/customize-messages/set-message-type
[fcm-about]: https://firebase.google.com/docs/cloud-messaging/concept-options
[apns-token]: https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns
[apns-archive]: https://developer.apple.com/library/archive/documentation/NetworkingInternet/Conceptual/RemoteNotificationsPG/CommunicatingwithAPNs.html
[apns-nse]: https://developer.apple.com/documentation/usernotifications/modifying-content-in-newly-delivered-notifications
[nc-push]: https://nextcloud.com/blog/nextclouds-push-notifications-for-ios-and-android/
[nc-privacy]: https://nextcloud.com/privacy/
[sygnal]: https://spec.matrix.org/v1.9/push-gateway-api/
[mm-hpns]: https://docs.mattermost.com/deploy/mobile-hpns.html
[rc-push]: https://docs.rocket.chat/docs/push
[ha-push]: https://companion.home-assistant.io/docs/notifications/notification-details
[element-up]: https://github.com/element-hq/element-android/blob/develop/docs/unifiedpush.md
[fd-up]: https://f-droid.org/2022/12/18/unifiedpush.html
[up-5y]: https://f-droid.org/2026/01/08/unifiedpush-5-years.html
[up-intro]: https://unifiedpush.org/developers/intro/
[up-android]: https://github.com/UnifiedPush/specifications/blob/main/specifications/android.md
[up-efcm]: https://unifiedpush.org/kdoc/embedded_fcm_distributor/
[up-decentral]: https://unifiedpush.org/news/20250131_push_for_decentralized/
[fd-af]: https://f-droid.org/en/docs/Anti-Features/
