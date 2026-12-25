# 0005: Live updates on a Ktor WebSocket, uploads on our own tus loop

The app keeps one Ktor WebSocket to `/api/v1/events`, with the bearer token in
the upgrade's header and replay on reconnect. Files upload through a small tus
client of our own on Ktor, which resumes after a dropped signal or a killed
app.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

Live updates are one WebSocket with numbered events, replay on reconnect and
"refetch" when the gap is too old
([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md));
clients refetch rather than patch. Native apps authorise the upgrade with
`Authorization: Bearer`, never a token in the URL
([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).
Uploads are tus 1.0.0 with creation, expiration and termination, no checksum,
and `413` with `Tus-Max-Size`
([architecture 0008](../../architecture/decisions/0008-file-storage.md),
[architecture › Storage port](../../architecture/spec.md#storage-port),
`packages/contracts/src/uploads.ts`).
Ktor's WebSockets plugin runs on OkHttp (Android) and Darwin (iOS), and both
send a header set on the request
([openapi-kotlin-clients.md](../research/openapi-kotlin-clients.md#live-updates-socket)).
The Java tus clients are Android-only and haven't released since May 2025;
Ktus is a KMP client with one maintainer
([openapi-kotlin-clients.md](../research/openapi-kotlin-clients.md#tus-uploads)).

## Decision

- **One socket per signed-in app**, opened by Ktor's `WebSockets` plugin on
  the OkHttp engine (Darwin on iOS), with `Authorization: Bearer` set in the
  request block, since Ktor's `Auth` plugin doesn't reach socket requests.
- **Subscriptions** are the event types of the screens on the back stack,
  sent as the web app sends them.
- **Replay:** the client keeps the last `sequence` and resends it on
  reconnect; a "refetch" answer invalidates every cached query, as the web
  app does. An event maps to the queries it invalidates; the app never
  patches data from an event.
- **When it's open:** while the app is in the foreground. It closes in the
  background and reconnects on return and on a network change, with
  exponential backoff and jitter. Background delivery is push, which is the
  [notifications](../../notifications/README.md#later-mobile-app) domain's
  question.
- **Uploads:** our own tus client in `shared` on the app's Ktor client, about
  150 lines: `POST` to create, `PATCH` chunks streamed from the file with
  `Upload-Offset`, `HEAD` to resume, `DELETE` to cancel. It sends
  `Tus-Resumable: 1.0.0`.
- **Resume:** each upload's `Location`, file and offset are kept in the local
  database ([0006](0006-secure-storage-cache-offline.md)), so an upload goes
  on after a lost signal or a killed app, until the server's
  `Upload-Expires`.
- **Limits:** a `413` shows the limit from `Tus-Max-Size`, as the web does.
- **Downloads** stream through Ktor with `Range`, never through the generated
  calls ([0004](0004-generated-api-client.md)).
- **On iOS** URLSession sends the hand-set `Authorization` on the upgrade, as
  the UI tests of [0034](0034-sign-in-and-live-updates-on-ios.md) check.

## Reasons

- The same socket, events and replay as the web: one live-updates design,
  as live-updates 0001 meant.
- Refetching keeps the phone's data rules on the server.
- The header keeps the token out of URLs and logs, as 0007 requires.
- Our server speaks four tus requests; a client of our own is small, fits
  our Ktor client and its auth, and has no outside maintainer to wait for.
- Keeping the resume state in the database makes an upload survive a killed
  app, the common case on a phone.

## Alternatives rejected

- **The token in the socket's URL:** refused by architecture 0007.
- **A socket kept open in a background service:** battery cost and Android's
  background limits; push is decided elsewhere.
- **tus-android-client:** Android only, no iOS path, no release since 2025.
- **Ktus:** fits, but a one-maintainer library for 150 lines of protocol.
- **The generated `appendToUpload`:** takes each chunk as a whole
  `ByteArray` and knows nothing of resume.
