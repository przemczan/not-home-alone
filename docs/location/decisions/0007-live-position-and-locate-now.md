# 0007: Positions reach open maps as live events; "locate now" is a push the app acts on

A new position sends a live event to every open map that may see the member,
and the map refetches. "Locate now" sends the member's phone a push of its
own kind, outside quiet hours and the notification settings, which puts the
phone in live mode for a few minutes.

- **Status:** agreed, 2026-12-19, in [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e), settled from the research and earlier decisions.

## Context

- Live updates use one WebSocket per open screen. Events carry ids, not
  content, and the client refetches. Each event names an audience, and the
  server filters it per member at sending and at replay
  ([live-updates spec](../../live-updates/spec.md#transport-and-events),
  [live-updates 0003](../../live-updates/decisions/0003-permission-filter.md)).
  The Android app uses the same socket with its bearer session.
- Push reaches the app by UnifiedPush in both builds, with FCM embedded in
  `play`. A push carries `{ v, id, title, body, link, tag }` and passes the
  per-type switches and quiet hours
  ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md)).
- A `location` service can start from the background only with background
  permission, and then only from a high-priority FCM message, a member's tap,
  UnifiedPush's `RAISE_TO_FOREGROUND`, or with battery optimisation off
  ([locate now](../research/android-background-location.md#locate-now-through-push)).
- A member sees whoever shares with them
  ([0001](0001-family-map-and-who-shares.md)); a Child with control may pause
  or stop ([0002](0002-child-control-and-consent.md)).
- The location service holds no socket; a socket in a foreground service was
  rejected for push (notifications 0008).

## Decision

**Live events to open maps.**

- `location.position-changed { memberId }`: published when an upload changes
  the member's newest position ([0006](0006-storage-and-retention.md)), at most
  once per upload.
- `location.member-shown` and `location.member-hidden { memberId }`: sent to a
  viewer when a member starts or stops sharing with them, or pauses, as
  live-updates 0003 asks of every module.
- **Audience:** a list of the members who may see that member's position now,
  by 0001 and 0002, never everyone with view. The server's filter applies as
  for every module.
- The map refetches the newest positions on an event, as every client does.
- Both are zod schemas in `packages/contracts`, so the Android app gets them
  from the OpenAPI file.

**Watching keeps a moving phone live.**

- An open map tells the server which members it shows, again every minute
  while open. The server keeps this in memory only.
- When a phone of a watched member uploads, the answer says "watched", and the
  phone switches to live mode for 5 more minutes
  ([0003](0003-android-collection.md)).
- Opening the map sends no push: a still phone answers only "locate now".

**"Locate now".**

- **The request:** `POST /api/v1/location/members/{memberId}/locate`, by a
  member who may see that member now. At most one per asker and member a
  minute (429 past it).
- **No phone to reach:** if the member has no `mobile-app` push registration,
  the answer is 409 `no-phone-to-reach`, and the map says the position
  updates when the phone next sends.
- **The push:** the same `WebPushChannel` and sender, encrypted to the device,
  with a field `action: "locate"` added to the payload, high urgency and a TTL
  of 2 minutes. It shows a short notification, "Anna asked where you are", in
  a silent channel of its own, so FCM keeps its priority and the member sees
  who asked.
- **Not a notification type:** it bypasses the per-type switches and quiet
  hours, isn't stored in the in-app list, and isn't sent as e-mail. A member
  can't switch it off while they share with the asker.
- **On the phone:**
  - the service runs: it switches to live mode;
  - it doesn't, and the member granted background: the app starts the service
    for live mode and stops it after, unless sharing is on;
  - otherwise: tapping the notification starts it.
- **On the map:** the asker sees "Locating…" until a newer position arrives,
  and after 60 seconds "No answer yet" with the last time seen.
- An app that predates `action` shows the notification and does nothing else.

## Reasons

- Live events keep the existing contract: ids only, refetch, a filtered
  audience.
- Piggybacking "watched" on uploads keeps a moving phone live without a push
  or a socket on the phone.
- A push of its own kind reaches a phone that is still or not running the
  service, which is the case "locate now" exists for.
- Quiet hours are for not being disturbed; a family asking where a member is
  needs an answer at night too, and the silent channel disturbs no one.
- Showing who asked keeps locating visible to the person located.

## Alternatives rejected

- **A push to every watched phone whenever a map opens:** a push per view,
  for every member on the map.
- **A socket in the location service:** rejected in notifications 0008 for
  battery and reach.
- **"Locate now" as a notification type:** quiet hours or a switched-off type
  would silently block it.
- **A data-only push with no notification:** FCM may lower its priority, and
  the member wouldn't know they were located.

## For the build

- Test on real phones, before relying on it: whether FCM turns
  `Urgency: high` into Android's high priority through the embedded
  distributor, whether the background start exemption reaches its receiver,
  and how the app reads the priority it got; and ntfy's `RAISE_TO_FOREGROUND`
  path. **Fallback** where a path fails: the notification's tap starts the
  service.
