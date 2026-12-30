# Location API

The Location routes and live-update events, declared as zod schemas in
`packages/contracts/src/location/`, so the Android app gets them from the
OpenAPI file ([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md)).
Errors are `application/problem+json`; the problem types named here are new
unless the platform has them.

The one location switch of [0012](decisions/0012-one-location-switch.md) is **built on the
server**, in [With one location switch](#with-one-location-switch). The web app and the
mobile app don't use it yet.

## Who may call

- **Access** is the module permission each route needs (`view` or `edit`),
  checked by the route gate; none answers 403 `module-permission-too-low`, and
  a switched-off module 404 `module-switched-off`
  ([modules spec](../modules/spec.md#permissions-and-items),
  [switching](../modules/spec.md#switching-a-module-on-or-off)).
- **"Shares with you"** below is [Who sees whom](spec.md#who-sees-whom) now;
  a member who doesn't answers 403 `not-shared-with-you`.
- **App only:** the routes marked so (positions, phone state, the notice
  shown and check-ins) accept only a session the mobile app signed in with,
  never a cookie session
  ([accounts 0016](../accounts-and-access/decisions/0016-mobile-app-sign-in.md),
  [0004](decisions/0004-sending-and-offline-queue.md#decision)); any other
  answers 403 `mobile-app-only`. With four routes needing it, the check is an
  access level in the route table, not code in each handler. As built, it is
  the route's `appOnly: true`, which the module guard checks after the
  permission, a secret-link route can't carry, and the OpenAPI document marks
  `x-app-only` with bearer-only security.

## Routes

**Sharing from the phone**

| Route | Access | Request → answer |
| --- | --- | --- |
| `POST /api/v1/location/positions` | edit, app only | `{ positions: [{ id, recordedAt, latitude, longitude, accuracyM, mode, moving?, silentAtRest?, batteryPercent }] }`, 1–100, oldest first → 200 `{ refused: [{ id, reason }], watched, sharing, location, sendForOwnReminders, sendFor }` |
| `PUT /api/v1/location/phone-state` | edit, app only | `{ state: "ok" \| "location-off" \| "permission-revoked" }` → 204 |

- **Positions** ([0004](decisions/0004-sending-and-offline-queue.md#decision),
  [0006](decisions/0006-storage-and-retention.md#decision)): an id already
  stored is ignored; a position refused on its own is named in `refused` with
  its reason and the rest stored: `latitude-out-of-range`,
  `longitude-out-of-range`, `too-old` (older than a history setting of 1 day
  or more, [data.md › History](data.md#history)) or `from-the-future` (more
  than 5 minutes ahead of the server's clock). A position taken while the
  member neither shared nor sent for their own reminders or for connections is
  refused as `not-sharing` (below). `moving` says whether
  the phone was moving, also in `live` mode; it is left out while the phone
  doesn't know, and by an older app
  ([0010](decisions/0010-who-is-moving.md#decision)). `silentAtRest` is true when
  the phone rests and sends nothing more until it moves; an iPhone sets it, and only
  when iOS will wake the app
  ([mobile 0038](../mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md)).
  `watched` is true when an open map shows the member
  ([Watching](#watching)). `sharing` is `on`, `paused` or `off`, so the phone
  stops its service when the member paused or stopped elsewhere. A malformed
  request is 422.
- **Each position is sorted by when it was taken,** not by the state at upload
  ([0011](decisions/0011-reminders-at-a-place.md#decision)). Taken while the
  member shared, it is stored and shown as ever, also when it is uploaded in a
  later pause. Taken while they didn't, but sent for their own reminders or for
  connections, it goes only to the [own track](data.md#tables) of what it was sent
  for, which no family member sees.
- **`sendForOwnReminders`** says whether the phone goes on sending for the
  member's own reminders, also when nobody sees them. `sharing` keeps its meaning,
  so an older app, which doesn't know the field, still stops on `off`. It never
  becomes true for connections.
- **`sendFor`** lists everything to go on sending for beside sharing:
  `own-reminders`, `connections`, both or neither, and nothing while location is
  Paused or Off. An app ignores one it doesn't know
  ([when](../integrations/decisions/0008-places-for-connections.md#when-the-phone-sends-for-it)).
- **Phone state** is what the phone sees of its own location, sent when it
  changes; for a Child without control, `location-off` and
  `permission-revoked` show on the map and notify the Parents
  ([0002](decisions/0002-child-control-and-consent.md#decision)).

**The map**

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/members` | view | → `{ members: [{ memberId, isYou, state, pausedUntil?, location?, latest? }] }`; the caller is one of them, `isYou: true`, with their own sharing state, switch (`location`) and newest position |
| `GET /api/v1/location/members/:memberId/history?from=&to=` | view, shares with you | → `{ positions: [{ recordedAt, latitude, longitude, accuracyM }] }` |
| `PUT /api/v1/location/watching` | view | `{ memberIds }` → 204 |
| `POST /api/v1/location/members/:memberId/locate` | view, shares with you | → 202 |
| `DELETE /api/v1/location/members/:memberId/history` | view; the member, or a Parent for a Child without control | → 204 |

- **Members:** each member who shares with the caller, and each whose state
  the caller is shown ("Paused until …", "Not sharing", location off), by
  [Who sees whom](spec.md#who-sees-whom). `state` is `sharing`, `paused`,
  `not-sharing` or `location-off`. `latest` holds `latitude`, `longitude`,
  `accuracyM`, `recordedAt`, `batteryPercent` and `placeName`: a family
  place's id and name, or the road and area it lies near, or none
  ([maps.md](maps.md#place-names)). It also holds `moving`, left out when the
  phone didn't say ([0010](decisions/0010-who-is-moving.md)), and `silentAtRest`,
  with which the position counts as old after 24 hours, not 2. Only a member
  who shares with the caller has `latest`.
- **History:** `from` and `to` are instants; the client sends the bounds of
  the day it shows. Only positions inside the caller's sharing periods with
  that member, within the history setting
  ([data.md](data.md#tables)). The caller's own history is all theirs, within
  the history setting.
- **Delete history:** recorded in the audit log when a Parent deletes a
  Child's; anyone else gets 403 `forbidden`
  ([data.md](data.md#who-deletes-history)).

**Sharing settings**

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/sharing` | view | → `{ location, shareWith, pausedUntil, stopped, temporaryShares, checkInRecipients, decidesOwnLocation?, noticeShown, historyDays, membersWithAccess }` |
| `PUT /api/v1/location/sharing` | edit | `{ shareWith, pausedUntil, stopped, checkInRecipients }` → 200, the same shape |
| `PUT /api/v1/location/switch` | edit | On, Paused or Off ([body](#with-one-location-switch)) → 200, the same shape |
| `POST /api/v1/location/temporary-shares` | edit | `{ memberIds, until }` (`until` empty for "until I stop") → 201 |
| `DELETE /api/v1/location/temporary-shares/:shareId` | edit | → 204 |
| `POST /api/v1/location/sharing/notice-shown` | edit, app only | → 204 |
| `GET /api/v1/location/members/:childId/control` | view, Parent | → `{ decidesOwnLocation }` |
| `PUT /api/v1/location/members/:childId/control` | view, Parent | `{ decidesOwnLocation }` → 204 |

- A Child without control may change only `shareWith` among other Children and
  `checkInRecipients`; pausing or stopping is 403 `child-without-control`
  ([0002](decisions/0002-child-control-and-consent.md#decision)).
- `shareWith`, a temporary share's `memberIds` and `checkInRecipients` take
  only members with view or edit; others are 422. A member the list already
  names stays in it when set to none, so the settings as read save again.
  `membersWithAccess` lists the other members with view or edit, so the app
  and the web offer only them.
- A session signed in as a shared device can't turn location on, or let anyone
  new see the member: 403 `shared-device` ([android.md](android.md#the-location-service)).
- `control`, read or set, on a member who isn't a Child, or by a Child, is 403 `forbidden`.

**Check-ins**

| Route | Access | Request → answer |
| --- | --- | --- |
| `POST /api/v1/location/check-ins` | edit, app only | `{ text, recipientIds, position: { latitude, longitude, accuracyM, recordedAt }, postToChat }` → 201 |

- It sends the `check-in` notification ([spec](spec.md#notifications)) and
  stores nothing of its own; the notification row keeps the position in its
  params. The notification's link is `/location?member=<sender id>`, and its
  body key is `notifications.checkIn.<kind>.<text>`, where kind is `atPlace`,
  `near` or `unnamed` and text is `arrived`, `on-my-way`, `home`, `left` or
  `ok`.
- A recipient who is unknown, removed, without view or edit on location, or
  the sender is 422 `location-member-not-allowed`, with their ids in
  `reasons`.
- `postToChat` also posts a message to the family chat through the platform's
  family post ([modules 0019](../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md)),
  in the same transaction as the notification. It is checked first, and
  nothing is sent when it is refused: Chat off is 409 `module-switched-off`,
  and no edit on chat is 403 `module-permission-too-low`.

**Places**

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/places` | view | → `{ places: [{ id, name, latitude, longitude, radiusM, icon, createdBy, connectionsMayKnow }] }` |
| `POST /api/v1/location/places` | edit | `{ name, latitude, longitude, radiusM, icon }` (50–1000, 150 when left out; `pin` when left out) → 201, the place |
| `PATCH /api/v1/location/places/:placeId` | edit | any of the same → 200 |
| `DELETE /api/v1/location/places/:placeId` | edit; creator, Parent or admin | → 204; others 403 `forbidden` |
| `PUT /api/v1/location/places/:placeId/connections` | edit, Parent | ticks it, so connections may know who is there → 200, the place; others 403 `forbidden` |
| `DELETE /api/v1/location/places/:placeId/connections` | edit, Parent | takes the tick off → 200, the place; others 403 `forbidden` |
| `GET /api/v1/location/place-alerts` | view | → `{ alerts: [{ placeId, memberId, onArrive, onLeave }] }` |
| `PUT /api/v1/location/place-alerts` | view | the whole list → 200 |
| `GET /api/v1/location/search?q=&lang=` | edit | 3–100 characters → `{ source: map-file \| maptiler \| stadia \| null, results: [{ name, area, kind, latitude, longitude }] }`, at most 20; a hosted search unreachable is 502 `address-search-unavailable` ([maps.md](maps.md#address-search)) |

- An alert about a member who doesn't share with the caller now is kept but
  sends nothing ([0009](decisions/0009-places-and-alerts.md#decision)).

**What connections know** ([integrations](../integrations/home-assistant.md#places-for-connections)),
from server 1.31.0:

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/connections/me` | view | → `{ mayKnow, withoutSharing, decidedBy: member \| parent, connections: [{ id, name }], places: [{ id, name, icon }], told: [{ placeId, state }], unknownBecause }` |
| `PUT /api/v1/location/connections/me` | view | `{ mayKnow }` → 200, the same shape; 403 `child-without-control`; a yes in a shared device's session 403 `shared-device` |
| `GET`, `PUT /api/v1/location/connections/:memberId` | view, Parent | the same for a Child without control; any other caller or member is 403 `forbidden`, an unknown one 404 `not-found` |
| `PUT /api/v1/location/sending/phone` | edit, app only | `{ canSendFor: ["own-reminders", "connections"] }` → 200 `{ sendFor }` |

- **`told`** is what connections are told now, `at`, `not-at` or `unknown` for each
  ticked place, and null while the choice is off. `unknownBecause` says why every
  place is `unknown`
  ([the reasons](../integrations/decisions/0008-places-for-connections.md#the-choice)).
- **`withoutSharing`** comes with a member's own yes. A Parent's yes for a Child never
  sets it.
- **The phone** reports what it can send for, at start and whenever a choice changes.
  A purpose the server doesn't know is ignored. Older apps call
  `/location/reminders/phone` (below), and count as too old for connections: only what
  the member shares reaches one from them.
- **A connection** reads `GET /api/v1/integrations/places`
  ([integrations api](../integrations/api.md#routes)), which answers with Location
  switched off too.

**Reminders** ([reminders.md](reminders.md)), each member's own: another
member's answers 404 `not-found`, as an unknown one does.

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/reminders` | view | → `{ reminders: [{ id, text, memberId, when, place, repeat, link, group, setAt, lastCameAt, notWorking }], ownLocation: { on, blockedBy } }` |
| `POST /api/v1/location/reminders` | view; about yourself, edit | `{ text, memberId, when, place, repeat?, link? }` → 201, the reminder |
| `PATCH /api/v1/location/reminders/:reminderId` | the same | any of the same, `link: null` for none → 200, the reminder |
| `DELETE /api/v1/location/reminders/:reminderId` | view | → 204; it also clears one that came |
| `POST /api/v1/location/reminders/:reminderId/restore` | view | → 200, the reminder as it was, for a day after it was deleted |
| `POST /api/v1/location/reminders/:reminderId/set-again` | view; about yourself, edit | → 200, the reminder, set from now on |
| `PUT /api/v1/location/reminders/own-location` | edit | `{ on }` → 200 `{ on, blockedBy }` |
| `PUT /api/v1/location/reminders/phone` | edit, app only | `{ canSend }` → 200 `{ sendForOwnReminders }` |

- **Fields:** `when` is `arrive` or `leave`; `place` is `{ kind: "place",
  placeId }` or `{ kind: "any", icon }`, never the plain `pin`; `repeat` is
  `once` (when left out) or `every-time`. `link` is resolved for the caller on
  every read. `group` is `not-working`, `set` or `came`, and the list comes in
  that order. `notWorking` is `{ reason, pausedUntil? }` or null, with the codes
  in [When it can't work](reminders.md#when-it-cant-work).
- **Refused when adding or changing:** about yourself with view, 403
  `module-permission-too-low`; someone the map doesn't show the caller, 422
  `location-member-not-allowed`; an unknown place, 404 `not-found`; a link the
  caller may not open, a private note's included, 400 `validation-failed` with
  the reason `link-not-available`. A person, place or link that stays as it is
  isn't checked again. More than 100 set is 409 `too-many-reminders`, also when
  restoring or setting again.
- **Changing** who, when or where counts as setting it now. One that came stays
  so until it is set again.
- **`ownLocation.on`** is true while the member's location is On, and never for a
  Child without control, who has no switch.
- **`PUT …/own-location`** is for older apps, whose switch "Use my location for my
  own reminders" calls it ([what it does now](#with-one-location-switch)). Turning it
  on is 403 `shared-device` in a shared device's session and 403
  `child-without-control` for a Child without control. `blockedBy` says so before
  they try, or `view-only`.
- **The phone** reports whether it can send for own reminders, at start and
  whenever the reminders or the member's location settings change, and is told
  whether to send now.
  An app that never reports counts as too old for them.

**The map's source and the family settings** ([maps.md](maps.md))

| Route | Access | Request → answer |
| --- | --- | --- |
| `GET /api/v1/location/tiles/:z/:x/:y` | view | → the vector tile; 204 where the file has none; 404 `no-map-file` |
| `GET /api/v1/location/map` | view | → `{ source, ready, attribution }`, the style the apps load |
| `GET /api/v1/location/settings` | admin | → `{ historyDays, mapFile, hostedMap, download }` |
| `PUT /api/v1/location/settings` | admin | `{ historyDays, hostedMap }` → 200, the settings |
| `POST /api/v1/location/map/size` | admin | `{ area }` → `{ bytes, freeBytes, reserveBytes, buildDate }` |
| `POST /api/v1/location/map/download` | admin | `{ area }` → 202; `download` in the settings shows its progress; 409 `not-enough-space`, `map-download-running` |

## With one location switch

**Built on the server.** The web app and the mobile app don't use it yet.
[0012 › The API](decisions/0012-one-location-switch.md#the-api) has the reasons, and
[Older apps and other sides](decisions/0012-one-location-switch.md#older-apps-and-other-sides)
what app 0.13.0 does. Additions only.

**`PUT /api/v1/location/switch`** takes one of three bodies and answers 200 with the
sharing settings, as `GET /location/sharing` does:

| Body | What it does |
| --- | --- |
| `{ "to": "on", "shareWith": [], "temporaryShareIds": [], "mayKnow"? }` | On. Exactly the members in `shareWith` see the caller, nobody when it is empty. The temporary shares named go on and the others end; one that ended already is ignored. `mayKnow` sets the choice for connections, and leaves it as it is when left out |
| `{ "to": "paused", "until" }` | Paused until then, and On again by itself |
| `{ "to": "off" }` | Off. Who was chosen stays stored |

- **Refused:** 403 `child-without-control` for a Child without control, who has no
  switch; 403 `shared-device` when a shared device's session turns location on, or on
  sooner, while pausing or turning off from On works there; 422
  `location-member-not-allowed` for a member who can't be named; 400
  `validation-failed` for a pause that doesn't end in the future.
- **`location`** is `on`, `paused` or `off`: the switch itself, whoever sees the
  member. It is in the sharing settings, in the caller's own entry of the map and in
  an upload's answer. A Child without control is always `on`, a member who may only
  view always `off`. `sharing` in an upload's answer keeps its meaning, so On with
  nobody is `off` there.
- **New members start Off.**
- **`sendFor`** by state:

  | Location | `sendFor` has |
  | --- | --- |
  | On | `own-reminders` while a reminder about themselves is set; `connections` while the member's yes covers times when nobody sees them, a place is ticked and something asks |
  | Paused or Off | Nothing |

  Each is there only for a phone that can send for it. It is always empty for a Child
  without control and in a shared device's session.
- **`whileNobodySees`** in the answer about connections says whether the yes also covers
  On with nobody. It replaces `withoutSharing`, which stays beside it with the same value
  ([the choice](../integrations/decisions/0008-places-for-connections.md#the-choice)).
- **`PUT /location/reminders/own-location`** stays for older apps. `{ "on": true }`
  changes nothing while location is On. While it is Paused or Off, it turns location
  On with nobody, or answers 409 `location-off` when someone is chosen or a temporary
  share runs, as that would show the member to them. `{ "on": false }` changes nothing.
- **`POST /location/temporary-shares`** while Off, with nobody chosen and no other share
  running, turns location On for that share, and Off again when it ends, also when
  it was paused meanwhile.
- **No reason code is added.** `not-sharing` in `unknownBecause` covers Paused, Off, and
  On with nobody when the yes doesn't cover it. `own-location-not-used` in `notWorking`
  means Paused or Off, with `pausedUntil` while Paused.

## Live-update events

| Event | Fields | Audience | From |
| --- | --- | --- | --- |
| `location.position-changed` | `memberId` | the members who may see that member's position now, never everyone with view | [0007](decisions/0007-live-position-and-locate-now.md#decision) |
| `location.member-shown` | `memberId` | the viewer a member starts sharing with | [0007](decisions/0007-live-position-and-locate-now.md#decision) |
| `location.member-hidden` | `memberId` | the viewer a member stops sharing with, or pauses for | [0007](decisions/0007-live-position-and-locate-now.md#decision) |
| `location.place-changed` | `placeId` | everyone with view | places are shared items, live as other modules' ([live-updates 0002](../live-updates/decisions/0002-live-changes-per-module.md)) |
| `location.place-deleted` | `placeId` | everyone with view | the same |
| `location.map-changed` | none | everyone with view | an admin changed the map's source, or a map file finished downloading; the apps refetch `GET /api/v1/location/map` and draw the map again ([location-fixes](design/location-fixes.html#a-source)) |
| `location.member-arrived-at-place`, `location.member-left-place` | `memberId`, `placeId` | connections with "Know which places members are at", while the member lets them and the place is ticked; never a member | [integrations](../integrations/home-assistant.md#events) |
| `location.reminders-changed` | none | the reminders' owner alone | their reminders, or what their phone can or is to send for changed, or one came; their reminders refetch ([reminders.md](reminders.md)). It is also sent with every `own-location-changed`, for app 0.13.0 |
| `location.own-location-changed` | none | the member alone | their switch, who sees them, a "Share for a while" or what connections may know changed, on any device; their settings refetch. A pause or a share that ends by itself sends none ([0012](decisions/0012-one-location-switch.md#the-api)) |

- `position-changed` goes at most once per upload, when the member's newest
  position changed. A state change seen by a viewer ("Paused until …", location
  off) sends that viewer `member-shown` or `member-hidden`, so the map
  refetches. As built, too long without a position sends no event, as nothing
  runs at that moment but the `child-location-off` reminder: the map shows
  location off on its next fetch.
- Events carry ids only; the client refetches
  ([live-updates spec](../live-updates/spec.md#transport-and-events)). The
  Today card stays current through the module's `liveQueries`.

## Watching

- An open map sends `PUT /api/v1/location/watching` with the members it
  shows, again every minute while open. The server keeps it in memory only,
  one per session, for 2 minutes a renewal, and forgets a map that stops
  renewing. An empty list forgets it at once.
- An upload by a member an open map shows, of a viewer who may see that
  member now, answers `watched: true`; the phone stays in
  live mode for 5 more minutes. Opening the map sends no push
  ([0007](decisions/0007-live-position-and-locate-now.md#decision)).

## Locate now

From [0007](decisions/0007-live-position-and-locate-now.md#decision):

- At most one per asker and member a minute: 429 past it.
- No `mobile-app` push registration for that member: 409
  `no-phone-to-reach`, and the map says the position updates when the phone
  next sends.
- The push goes through the same `WebPushChannel` and sender, encrypted to
  the device, with `action: "locate"` added to the push payload
  ([notifications › Push payload](../notifications/spec.md#push-payload)),
  high urgency and a TTL of 2 minutes. Its title says who asked.
- It is not a notification type: no switches, no quiet hours, not in the
  in-app list, never e-mailed. What the phone does is in
  [android.md](android.md#locate-now).
