# Build plan

The build is split into 16 parts, in the order they're built. Each part
becomes one follow-up Initiative, captured as an Idea in The Office; part 14,
Location, was built by the Initiative
[Location: build](/work/initiatives/c78bbd61-7979-482a-9343-4b1d3722ee2d), in
sub-parts of one Task each. Part 15, Documents, is built the same way by
[Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3), and
part 16 by [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1).
The walking skeleton comes first and proves the module contract and the memory
budget with code that stays.

Sizes are rough: **S** is one Task, **M** a few, **L** several. Each part
cites the docs it builds by path. A part's Initiative reads them, and does not
restate them. The CTO agreed this split and order on the
[hand-off Task](/tasks/3b960997-3103-4de6-99a7-6fac02cbcf04) of
[NotHomeAlone: finish spec and design](/work/initiatives/eb30c590-2d94-412f-be35-43f43d5b6a83).

**Running alongside each other:** after part 1, parts 2, 3 and 13 can run at
the same time. After part 4, parts 5, 6 and 7 can. After part 5, parts 8, 9,
10 and 12 can too, and part 14 can start beside them.

## 1. Walking skeleton

**Outcome:** the smallest NotHomeAlone that works end to end, built as code
that stays. It answers the two Prototype questions handed to the build. It
holds:
- The repo and its checks.
- The server and the web shell.
- Password sign-in, with the first admin coming from a set-up link.
- The Parent and Child roles.
- The module contract, carried through by the shopping list's core.
- Live updates.
- A release running on a 2 GB Raspberry Pi.

The shopping list's core is exactly this: shared lists (make and rename), and
items added by name and ticked or unticked, each recording who added or bought
it. An admin switches it on and off, and changes are live on every open screen.
Only members whose role default gives them edit or view see it. Everything else
in the shopping list is part 6.

The release is a bundle with its own Node 24, run by a systemd unit on 64-bit
Raspberry Pi OS. Its memory is measured idle and under a family's load. The
results are written as ADRs:
- the memory baseline in `architecture/decisions/`;
- the module contract as built in `modules/decisions/`.

Parts 8 and 12 cite that measured baseline.

**Cites:** [architecture/spec.md](architecture/spec.md); [architecture 0001](architecture/decisions/0001-minimum-target-server.md), [0002](architecture/decisions/0002-sqlite-database.md) to [0005](architecture/decisions/0005-web-app-stack.md), [0010](architecture/decisions/0010-family-key.md), [0011](architecture/decisions/0011-checks-and-tooling.md), [0012](architecture/decisions/0012-translations.md); [architecture README › Handed to the build](architecture/README.md#handed-to-the-build); [modules/spec.md](modules/spec.md), [modules README › Handed to the build](modules/README.md#handed-to-the-build); [live-updates/spec.md](live-updates/spec.md#transport-and-events); [accounts-and-access/spec.md](accounts-and-access/spec.md#roles-and-permissions); [accounts 0005](accounts-and-access/decisions/0005-first-admin.md); [shopping-list/spec.md](shopping-list/spec.md#lists); [installation 0003](installation/decisions/0003-bundled-node.md).

**Waits for:** nothing. **Size:** L. **Idea:** [Walking skeleton](/work/ideas?idea=51dd8944-50ea-4db8-8302-3ea7ce9ae4d3).

## 2. Design system and app shell

**Outcome:** the app looks and moves like NotHomeAlone. It holds:
- `@nothomealone/design-system` with its tokens and the brand check.
- Light and dark themes, and the mobile-first layout.
- The bottom bar.
- The logo and brand assets in the app.
- The family name in the header.
- App install on phones.

**Cites:** [design-system/spec.md](design-system/spec.md); [design-system/logo/](design-system/logo/); [product 0011](product/decisions/0011-across-modules.md).

**Waits for:** 1. **Size:** M. **Idea:** [Design system and app shell](/work/ideas?idea=22ac8ac2-f20a-476f-bbf9-53dba854f2ae).

## 3. File storage

**Outcome:** files are stored on disk in the data volume through the storage
port. It holds:
- tus uploads and Range downloads.
- Write-once files, with deletions held during a snapshot.
- The upload free-space reserve.

**Cites:** [architecture/spec.md › Storage port](architecture/spec.md#storage-port); [architecture 0008](architecture/decisions/0008-file-storage.md), [0017](architecture/decisions/0017-write-once-storage-port.md); [chat 0003](chat/decisions/0003-file-size-and-free-space-reserve.md).

**Waits for:** 1. **Size:** M. **Idea:** [File storage](/work/ideas?idea=dca9c463-83be-45a8-bd36-b0574199222c).

## 4. Accounts and access

**Outcome:** accounts and access are complete. It holds:
- SSO (Google, GitHub, OIDC), passkeys, and the admin's second factor.
- Invitations and set-up links, and members without email.
- Shared devices and session lifetimes.
- Permissions per module, with role defaults.
- Profile, member colour and avatar.
- Leaving and removing a member.
- The audit log, sign-in rate limits, and `reset-admin`.
- Settings › Family: name and time zone.

**Cites:** [accounts-and-access/spec.md](accounts-and-access/spec.md) and its [ADRs](accounts-and-access/README.md#decisions); [modules 0009](modules/decisions/0009-none-hides-the-module.md) to [0012](modules/decisions/0012-removed-member-handler.md); [design-system/spec.md › Member colours](design-system/spec.md#member-colours); [product 0016](product/decisions/0016-family-name.md).

**Waits for:** 1, 2, 3. **Size:** L. **Idea:** [Accounts and access](/work/ideas?idea=e12da3fb-eb3b-4224-adfb-30075b33283b).

## 5. Notifications

**Outcome:** members hear of things with the app closed. It holds:
- The in-app list and web push.
- Settings per type, and quiet hours.
- The one reminder timer.
- Admin alerts.

**Cites:** [notifications/spec.md](notifications/spec.md) and its [ADRs](notifications/README.md#decisions).

**Waits for:** 4. **Size:** M. **Idea:** [Notifications](/work/ideas?idea=65668009-a350-4b43-8591-8de5164f30b1).

## 6. Shopping list

**Outcome:** the shopping list beyond part 1's core. It holds:
- Private lists, and the item fields (quantity, unit, category, note).
- History and favourites.
- The removed-member handler.
- The offline outbox and its field-by-field merge.

**Cites:** [shopping-list/spec.md](shopping-list/spec.md) and its [ADRs](shopping-list/README.md#decisions); [product 0006](product/decisions/0006-shopping-list-scope.md); [live-updates/spec.md › Offline shopping list](live-updates/spec.md#offline-shopping-list); [live-updates 0004](live-updates/decisions/0004-shopping-list-sharing-events.md), [0007](live-updates/decisions/0007-shopping-list-offline-queue.md), [0008](live-updates/decisions/0008-shopping-list-offline-merge.md).

**Waits for:** 4. **Size:** M. **Idea:** [Shopping list](/work/ideas?idea=7c89bfea-0faa-447f-a175-41b4c3f08d48).

## 7. Notes

**Outcome:** the notes module. It holds:
- Private and shared notes.
- Folders, pins and archive.
- Editing at the same time, and version history.
- The Tiptap Markdown editor.

**Cites:** [notes/spec.md](notes/spec.md) and its [ADRs](notes/README.md#decisions); [product 0007](product/decisions/0007-notes-scope.md); [live-updates 0005](live-updates/decisions/0005-notes-hidden-and-saved-events.md); [design-system 0012](design-system/decisions/0012-tiptap-markdown-editor.md).

**Waits for:** 4. **Size:** M. **Idea:** [Notes](/work/ideas?idea=5bab5d18-0386-44b5-b36d-59e16adec305).

## 8. Chat

**Outcome:** the chat module. It holds:
- Conversations, messages, "Seen by", and edit and delete.
- Files, and image copies without metadata.

Its first Task, the Prototype on HEIC and video, is done
([chat README › Handed to the build](chat/README.md#handed-to-the-build)):
- **Video:** stripped by stream copy and given a poster frame with a minimal
  ffmpeg ([chat 0008](chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md)).
- **HEIC:** the shipped sharp can't decode it; ffmpeg does, and the original
  is stored as a JPEG ([chat 0009](chat/decisions/0009-heic-decoded-by-ffmpeg.md)).

"Chat: images and video" is built, with the commands, the one-at-a-time
limit and the timeouts those ADRs give ([chat 0014](chat/decisions/0014-images-and-video-as-built.md)).
The ffmpeg itself ships with every release (part 12). Checking it under the
unit's hardening on a real Pi, real phone files, and filling in the figures
from `tools/load`'s media step, as architecture 0019's 50 MB rule asks, are
still open ([installation 0023 › Caveats](installation/decisions/0023-bundled-ffmpeg.md#caveats)).

**Cites:** [chat/spec.md](chat/spec.md) and its [ADRs](chat/README.md#decisions); [product 0008](product/decisions/0008-chat-scope.md); [live-updates 0006](live-updates/decisions/0006-chat-conversation-audiences.md); [architecture 0019](architecture/decisions/0019-memory-baseline.md).

**Waits for:** 1 (the image and the memory baseline), 3, 4, 5. **Size:** L. **Idea:** [Chat](/work/ideas?idea=346a1a57-f420-4c1e-9d6c-97ee1d166811).

## 9. Tasks

**Outcome:** the tasks module. It holds:
- Tasks, giving a task to a member, and recurring tasks.
- Approval, points and rewards.
- Reminders.

**Cites:** [tasks/spec.md](tasks/spec.md) and its [ADRs](tasks/README.md#decisions); [product 0009](product/decisions/0009-tasks-scope.md); [accounts 0018](accounts-and-access/decisions/0018-tasks-parent-only-actions.md).

**Waits for:** 4, 5. **Size:** L. **Idea:** [Tasks](/work/ideas?idea=60c1fef5-9301-4bac-8d80-439c30e1d047).

## 10. Calendar

**Outcome:** the calendar module. It holds:
- Events and birthdays, with time zones.
- Reminders.
- The iCal feed and its rate limit.
- FullCalendar views restyled to the tokens.

**Cites:** [calendar/spec.md](calendar/spec.md) and its [ADRs](calendar/README.md#decisions); [product 0010](product/decisions/0010-calendar-scope.md); [design-system 0011](design-system/decisions/0011-fullcalendar-views.md); [accounts 0022](accounts-and-access/decisions/0022-ical-feed-rate-limit.md).

**Waits for:** 4, 5. **Size:** L. **Idea:** [Calendar](/work/ideas?idea=fe9344b8-afb5-48c1-890c-8b3ad8f0d5a2).

## 11. Today screen and links between modules

**Outcome:** the Today screen across the modules that are on, and links
between modules, resolved by the module they point to.

**Cites:** [product 0011](product/decisions/0011-across-modules.md), [product 0014](product/decisions/0014-module-contract-needs.md); [modules 0008](modules/decisions/0008-links-between-modules.md); [design-system 0008](design-system/decisions/0008-phone-navigation.md).

**Waits for:** 6, 7, 8, 9, 10. **Size:** M. **Idea:** [Today screen and links between modules](/work/ideas?idea=dc5d60b8-345a-459d-970a-bcd61118d3a0).

## 12. Installation, updates and backups

**Outcome:** a family installs, updates and backs up NotHomeAlone on its own.
It holds:
- The install script, upgrade and uninstall, and the helper service.
- Signed releases, and the container image on GHCR.
- A minimal LGPL ffmpeg and ffprobe in every release tarball, and so in the
  image, built per architecture from source pinned in `pins.json` against
  glibc 2.34 or older, and checked by `checkArchitecture`
  ([installation 0023](installation/decisions/0023-bundled-ffmpeg.md)).
  Done: the build container, its cache in CI, the licence and configure
  line in each tarball, the ffmpeg and zlib source tarballs as Release
  assets, the smoke tests on the host and in the image, and a media step in
  `tools/load`. Left: the measured sizes, a real-Pi run and real phone
  files (0023's Caveats).
- The OpenAPI file of each live API version attached to each GitHub Release
  and listed in the signed `SHA256SUMS`
  ([architecture 0015](architecture/decisions/0015-openapi-file-published.md)).
- Backups, restore, and the Updates and Backups screens.
- Backup and free-space alerts.
- The Caddy and Tailscale guides.

**Cites:** [installation/spec.md](installation/spec.md); [installation/install-script.md](installation/install-script.md); [installation/updates-and-backups.md](installation/updates-and-backups.md); [installation ADRs](installation/README.md#decisions); [architecture 0009](architecture/decisions/0009-backups-cover-files.md), [0015](architecture/decisions/0015-openapi-file-published.md), [0019](architecture/decisions/0019-memory-baseline.md).

**Waits for:** 1, 3, 5. **Size:** L. **Idea:** [Installation, updates and backups](/work/ideas?idea=a68b64ec-5b9a-4985-a9e7-d7b4652a612d).

## 13. API lifecycle and OpenAPI publishing

**Outcome:** the API is ready for a mobile app and for others. It holds:
- `GET /api/meta`.
- `Deprecation` and `Sunset` headers, and `410 Gone` for a retired version.
- The OpenAPI file served by the instance, described well enough for others
  to use.

**Cites:** [architecture/spec.md › API lifecycle](architecture/spec.md#api-lifecycle); [architecture 0006](architecture/decisions/0006-api-shape-and-versioning.md), [0013](architecture/decisions/0013-api-version-lifetime.md) to [0016](architecture/decisions/0016-api-documented-for-others.md).

**Waits for:** 1. **Size:** S. **Idea:** [API lifecycle and OpenAPI publishing](/work/ideas?idea=2501709b-b47a-4071-bc1f-8b14a27ad325).

## 14. Location

**Outcome:** the Location module: members see, on one family map in the web
app and the Android app, everyone who shares with them, with places and their
alerts, history, "Share my location for a while", check-ins and "locate now".
The Android app shares in the background in the `play` and `fdroid` builds,
and every position stays on the family's server. It is built in the
sub-parts below, each the size of one Task.

**Built** by the Initiative
[Location: build](/work/initiatives/c78bbd61-7979-482a-9343-4b1d3722ee2d),
each sub-part in its own Task. Left for after the feature is live:
- Battery and fix quality measured per mode on real phones, and the values
  tuned, in
  [Location on Android: measure battery and fix quality on real phones, and tune](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04).
  Until then the [Modes table](location/android.md#modes) holds the starting
  values, not yet measured.
- The "locate now" push paths run on real phones: the steps and an empty
  Results table are in
  [measuring.md › Testing "locate now"](location/measuring.md#testing-locate-now).
- Asking Protomaps whether many instances may extract from
  `build.protomaps.com`
  ([maps.md › Prototypes for the build](location/maps.md#prototypes-for-the-build)).

**Cites:** [location/spec.md](location/spec.md), [location/places.md](location/places.md), [location/data.md](location/data.md), [location/api.md](location/api.md), [location/maps.md](location/maps.md), [location/android.md](location/android.md); [location ADRs](location/README.md#decisions); the screens from [Location: screen design for the web app and the Android app](/tasks/8a8b518b-4d24-4fe4-b709-263c0befcbd8).

**Waits for:** 4 and 5 to start; 12 for 14.3, 11 for 14.4, 8 and 10 for
14.9; the screen design for the screens. Mobile sign-in
([accounts 0016](accounts-and-access/decisions/0016-mobile-app-sign-in.md))
and the app's push
([notifications 0008](notifications/decisions/0008-mobile-app-push.md)),
which 14.5 and 14.7 need, are built in `apps/mobile` by the
[Native mobile app](/work/initiatives/0f0fec75-8c9f-4a67-8fba-62a9203f5480)
Initiative, done. **Size:** L. **Initiative:** [Location: build](/work/initiatives/c78bbd61-7979-482a-9343-4b1d3722ee2d).

**Running alongside each other:** after 14.1, 14.2 and 14.3 can run at the
same time. After 14.2, 14.5 can; after 14.2 and 14.3, 14.4. After 14.3 and
14.5, 14.6 can. After 14.4 and 14.6, 14.7, 14.8 and 14.10 can.

### 14.1 Module, tables and who sees whom

**Outcome:** the `location` module definition and every migration; the
app-only access level in the route table; the sharing, temporary share and
Child control routes; sharing periods; the
member-removed and delete-data handlers; the `control-handed-over` and
`control-taken-back` notifications; and the `member-shown` and
`member-hidden` events. No screens.

**Cites:** [location/spec.md](location/spec.md), [location/data.md](location/data.md), [location/api.md › Who may call](location/api.md#who-may-call) and [› Sharing settings](location/api.md#routes); [location 0001](location/decisions/0001-family-map-and-who-shares.md), [0002](location/decisions/0002-child-control-and-consent.md), [0006](location/decisions/0006-storage-and-retention.md); [modules/spec.md](modules/spec.md#the-module-contract).

**Waits for:** 4, 5. **Size:** S.

### 14.2 Positions and history

**Outcome:** the positions upload with `watched` and `sharing`; the phone
state; the members, history, watching and delete-history routes; the history
purge; the `position-changed` event; the `child-location-off` notification
with its 2-hour check on part 5's reminder timer; and the Today card's server
side. No screens.

**Cites:** [location/api.md](location/api.md) (sharing from the phone, the map, live-update events and watching), [location/data.md › History](location/data.md#history); [location 0002](location/decisions/0002-child-control-and-consent.md), [0004](location/decisions/0004-sending-and-offline-queue.md), [0006](location/decisions/0006-storage-and-retention.md), [0007](location/decisions/0007-live-position-and-locate-now.md); [notifications/spec.md › Reminders](notifications/spec.md#reminders).

**Waits for:** 14.1. **Size:** S.

### 14.3 Map file and map settings on the server

**Outcome:** the map file in `<data>/maps/`, left out of backups and counted
in the free space alert; the admin command and the settings routes that pick
the area and download it; the tiles route; the style, fonts and sprites in
the release; the hosted map setting with its CSP origins; and place names
from the tiles. It starts with the prototypes 0005 names: where the extract
comes from and how the `pmtiles` binary ships, merging the world with a
country, and place names from the tiles, each with its fallback.

**Cites:** [location/maps.md](location/maps.md); [location 0005](location/decisions/0005-maps-and-place-names.md); [installation 0007](installation/decisions/0007-backups.md), [0017](installation/decisions/0017-free-space-alert.md), [0023](installation/decisions/0023-bundled-ffmpeg.md).

**Waits for:** 14.1, 12. **Size:** S.

### 14.4 Web map and sharing settings

**Outcome:** the web map with MapLibre GL JS 6 on the map's route: each member
who shares with you, their state, battery and place name, history by day;
the sharing settings, pause and "Share my location for a while"; "Decides
about their own location" on a Child's page; the admin's history and map
settings screen; the Today card; and the "Data licences" entry in About.

**Cites:** [location/spec.md](location/spec.md), [location/api.md](location/api.md), [location/maps.md](location/maps.md#map-libraries); the screen design; [modules/spec.md › Today cards](modules/spec.md#today-cards).

**Waits for:** 14.2, 14.3, 2, 11, the screen design. **Size:** S.

### 14.5 Android collection, the service and the offline queue

**Outcome:** `LocationSource` with its `play` and `fdroid` implementations;
the `location` foreground service with its still, moving and live modes, its
notification and the one-time notice; the Room queue and batched uploads with
retries; the phone state; and battery and fix quality measured per mode on a
Pixel, a Samsung and a Xiaomi, with the values tuned. The measuring build and
[measuring.md](location/measuring.md) are built; the measuring itself moved
to [its own Task](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04), after the
feature is live.

**Cites:** [location/android.md](location/android.md) (all but Permissions and Locate now); [location 0003](location/decisions/0003-android-collection.md), [0004](location/decisions/0004-sending-and-offline-queue.md); [mobile-app 0006](mobile-app/decisions/0006-secure-storage-cache-offline.md), [0011](mobile-app/decisions/0011-play-and-fdroid-flavors.md).

**Waits for:** 14.2. **Size:** S.

### 14.6 Android map and permission onboarding

**Outcome:** the `FamilyMap` composable with MapLibre Compose, the Google
Maps version in `play`, the map screen with history, the sharing settings in
the app, and the permission steps with the phone-maker checklist and "Sharing
may stop". It starts with 0005's prototype of MapLibre Compose sending the
session with each tile request, and the Google Maps key question.

**Cites:** [location/android.md › Permissions, in steps](location/android.md#permissions-in-steps), [location/maps.md](location/maps.md); [location 0003](location/decisions/0003-android-collection.md), [0005](location/decisions/0005-maps-and-place-names.md); the screen design.

**Waits for:** 14.3, 14.5, the screen design. **Size:** S.

### 14.7 "Locate now"

**Outcome:** the locate route with its limit and `no-phone-to-reach`; the push
with `action: "locate"` and its silent channel; the phone switching to live
mode or starting the service; "Locating…" and "No answer yet" on both maps;
and the push paths tested on real phones, with the tap as the fallback. The
steps for that test were written in
[Location: test "locate now" push on real phones](/tasks/7c53cee5-2a07-4472-88b3-14fb4e8e1537);
the user runs it after the feature is live.

**Cites:** [location/api.md › Locate now](location/api.md#locate-now), [location/android.md › Locate now](location/android.md#locate-now); [location 0007](location/decisions/0007-live-position-and-locate-now.md); [notifications 0008](notifications/decisions/0008-mobile-app-push.md).

**Waits for:** 14.4, 14.5. **Size:** S.

### 14.8 Places and alerts

**Outcome:** places added by a pin and their routes; presence and the
`arrived` and `left` notifications, checked on the server and following
sharing; the alerts each member picks; places in search, as a link target and
as place names; and the places screens on the web and in the app.

**Cites:** [location/places.md](location/places.md), [location/api.md](location/api.md#routes), [location/data.md](location/data.md#tables); [location 0009](location/decisions/0009-places-and-alerts.md); [modules 0008](modules/decisions/0008-links-between-modules.md), [0011](modules/decisions/0011-edit-and-delete-default.md).

**Waits for:** 14.4, 14.6. **Size:** S.

### 14.9 Check-ins and links with Chat and Calendar

**Outcome:** check-ins from the app with the `check-in` notification and the
post to chat; "Send to chat" on a place; and a Calendar event's place linking
to a family place.

**Cites:** [location/spec.md › Features](location/spec.md#features), [location/api.md](location/api.md#routes); [location 0008](location/decisions/0008-first-version-and-later.md); [chat/spec.md › Send to chat](chat/spec.md#send-to-chat); [calendar/spec.md](calendar/spec.md); [modules 0018](modules/decisions/0018-item-actions-through-the-shell.md).

**Waits for:** 14.8, 8, 10. **Size:** S.

### 14.10 Play submission

**Outcome:** the `play` build accepted with background location: the
declarations, the disclosure screen, the video, the privacy policy, and the
monitoring-app rules checked against location 0001.

**Cites:** [location/android.md › For the build](location/android.md#for-the-build); [location 0003 › For the build](location/decisions/0003-android-collection.md#for-the-build).

**Waits for:** 14.5, 14.6. **Size:** S.

## 15. Documents

**Outcome:** the Documents module: a family keeps its papers in one place on
the web and in the Android app, each private until shared, with reminders
before it expires, Renew with history, search and a Today card. It is built in
the sub-parts below, one Task each.

**Cites:** [documents/spec.md](documents/spec.md), [documents/api.md](documents/api.md) and the [documents ADRs](documents/README.md#decisions); [product 0017](product/decisions/0017-documents-module.md); [accounts 0017](accounts-and-access/decisions/0017-role-defaults-per-module.md#amendment-2026-12-24-documents); [modules/spec.md](modules/spec.md#the-module-contract).

**Waits for:** 3, 4, 5, 8 (its media port) and 11, all built. **Size:** M. **Initiative:** [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3).

**Running alongside each other:** 15.1 and 15.2 can run at the same time.
After 15.1 and 15.3, 15.4 and 15.5 can.

### 15.1 Screen design

**Outcome:** one HTML design of the web and Android screens, in light and
dark, in `docs/documents/design/`, approved by the user: the list, a document,
adding and editing, sharing, reminders, Renew, the Today card, what a Child
with view sees, and the empty, expired, loading, error and offline states.

**Cites:** [documents/spec.md](documents/spec.md); [design-system/spec.md](design-system/spec.md); [mobile-app/ui-guidelines.md](mobile-app/ui-guidelines.md).

**Waits for:** nothing in this part. **Size:** S. **Task:** [Documents: screen design for the web app and the Android app](/tasks/5aeca4dc-c5f7-4de8-8b45-5d9e28286e63).

### 15.2 Documents, files, sharing, Renew and search

**Outcome:** the `documents` module on the server with its tables, routes and
live events; who may see a document checked on every way in, proved by tests;
files through the storage port; and the member-removed and delete-data
handlers. No reminders and no screens.

**Cites:** [documents/api.md](documents/api.md); [documents 0001](documents/decisions/0001-private-until-shared.md) to [0005](documents/decisions/0005-renew-keeps-history.md), [0008](documents/decisions/0008-removed-owner.md); [architecture/spec.md › Storage port](architecture/spec.md#storage-port); [chat 0014](chat/decisions/0014-images-and-video-as-built.md).

**Waits for:** nothing in this part. **Size:** S. **Task:** [Documents on the server: documents, files, sharing, Renew and search](/tasks/fa71f70f-5001-41d1-adeb-3a6126ed7cf3).

### 15.3 Reminders and what expires soon

**Outcome:** the `document-expires` notification; the reminder choices and
picked members, kept in step with every change, a removed owner's included;
and the route the Today card reads.

**Cites:** [documents/spec.md › Reminders](documents/spec.md#reminders), [› Expiring soon and expired](documents/spec.md#expiring-soon-and-expired); [documents 0006](documents/decisions/0006-reminders.md) to [0008](documents/decisions/0008-removed-owner.md); [notifications/spec.md › Reminders](notifications/spec.md#reminders).

**Waits for:** 15.2. **Size:** S. **Task:** [Documents on the server: reminders and what expires soon](/tasks/63442a47-8f0a-4b40-8e0e-f26ba6687598).

### 15.4 Web app

**Outcome:** the Documents screens and the Today card on the web, in English
and Polish, live on every open screen.

**Cites:** [documents/spec.md](documents/spec.md); [the screen design](documents/design/documents.html); [modules/spec.md › Today cards](modules/spec.md#today-cards).

**Waits for:** 15.1, 15.3. **Size:** S. **Task:** [Documents in the web app, with the Today card](/tasks/329b83d7-1927-428c-aad5-f40a27ddd301).

### 15.5 Android app

**Outcome:** the same screens and a Today section in the Android app, with
photos taken or picked and PDFs picked on the phone.

**Cites:** [documents/spec.md](documents/spec.md); [the screen design](documents/design/documents.html); [mobile-app/ui-guidelines.md](mobile-app/ui-guidelines.md).

**Waits for:** 15.1, 15.3. **Size:** S. **Task:** [Documents in the Android app, with the Today card](/tasks/b55a5dae-7c71-4a72-876e-5cbb17f0cdbb).

## 16. Integrations

**Outcome:** a family connects NotHomeAlone to its own assistant, to Home
Assistant, to other services through webhooks and to an AI provider, and
decides what each may see and change. With nothing connected, NotHomeAlone stays
as private as it is today. It is built in the sub-parts below, one Task each.

**Built.** Real Claude, a real Home Assistant, a real AI provider and a real Pi
are still to be tried ([integrations/try-out.md](integrations/try-out.md)).

**Cites:** [integrations/spec.md](integrations/spec.md), [integrations/api.md](integrations/api.md) and the [integrations ADRs](integrations/README.md#decisions); [product 0018](product/decisions/0018-outside-services-off-until-turned-on.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md); [accounts 0031](accounts-and-access/decisions/0031-connections.md).

**Waits for:** 3 to 11 and 14, all built. **Size:** L. **Initiative:** [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1).

**Running alongside each other:** 16.1 and 16.2 can run at the same time.
After 16.2, 16.4, 16.5, 16.6 and 16.7 can.

### 16.1 Screen design

**Outcome:** one design of the web and Android screens, in light and dark, approved at
its Gate: Settings › Integrations, connecting an assistant, webhooks, the AI
provider, "Just say it", the home or away choice, and how an item shows what it
was made through. The [spec's product choices](integrations/spec.md#product-choices) were
accepted with it, by the CTO in the user's place. It is
[integrations/design/integrations.html](integrations/design/integrations.html),
one self-contained file that opens offline.

**Cites:** [integrations/spec.md](integrations/spec.md); [› Product choices](integrations/spec.md#product-choices); [design-system/spec.md](design-system/spec.md); [mobile-app/ui-guidelines.md](mobile-app/ui-guidelines.md).

**Waits for:** nothing in this part. **Size:** S. **Task:** [Integrations: screen design for the web app and the mobile app](/tasks/80dcc188-447c-4329-b7a2-f9bac1f43663).

### 16.2 Connections with their own permissions

**Outcome:** integration sessions on the server, with their token, modules and
abilities; every route closed to a connection unless opened, proved by a test;
the record of what an item was made through; and what ends when.

**Cites:** [integrations/api.md](integrations/api.md); [spec › What ends when](integrations/spec.md#what-ends-when); [integrations 0001](integrations/decisions/0001-connections-and-who-allows-them.md); [integrations 0004](integrations/decisions/0004-what-an-integration-session-may-do.md); [accounts 0031](accounts-and-access/decisions/0031-connections.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md).

**Waits for:** nothing in this part. **Size:** S. **Task:** [Integrations on the server: connections with their own permissions](/tasks/a7fcea95-3827-42f6-90cc-f3226a67c9cd).

### 16.3 Settings › Integrations

**Outcome:** an admin sees every connection, what it may reach and when it was last
used, makes an integration session and ends any of them.

**Cites:** [integrations/spec.md › Settings › Integrations](integrations/spec.md#settings--integrations); the screen design.

**Waits for:** 16.1, 16.2. **Size:** S. **Task:** [Settings › Integrations in the web app](/tasks/0e2323ea-b4cb-437d-a462-6d1ef224000c).

### 16.4 Assistant: sign-in with OAuth

**Outcome:** the server's own OAuth sign-in for assistants, both ways to register,
short tokens that work only for `/mcp`, and the `/.well-known` metadata. With the
first assistants comes what ends them, as the server has none before: their
member is removed, disabled or becomes a Child, all of the member's sessions end
for safety (a password reset, `reset-admin`), or the admin turns assistants off.

**Cites:** [integrations/assistants.md › Signing in](integrations/assistants.md#signing-in); [spec › What ends when](integrations/spec.md#what-ends-when); [api › Assistant sign-in](integrations/api.md#assistant-sign-in); [integrations 0002](integrations/decisions/0002-assistant-sign-in.md); [research](integrations/research/mcp-and-claude.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md).

**Waits for:** 16.2. **Size:** S. **Task:** [Assistant on the server: sign-in with OAuth](/tasks/fa3f52db-1b4f-4116-8361-0a2f09da0255).

### 16.5 Home Assistant: events and home or away

**Outcome:** the new task events, and home or away with one place marked Home, each
member's choice and a Parent's for a Child, sent only to connections that may
know; the socket open to integration sessions.

**Cites:** [integrations/home-assistant.md › Home or away](integrations/home-assistant.md#home-or-away); [› Events](integrations/home-assistant.md#events); [integrations 0005](integrations/decisions/0005-home-or-away.md); [location 0002](location/decisions/0002-child-control-and-consent.md).

**Waits for:** 16.2. **Size:** S. **Task:** [Home Assistant on the server: events, with each member's home or away choice](/tasks/edf5d93b-7bbc-4e2d-a19e-3d87abd4fb80).

### 16.6 Home Assistant: notifications and tasks

**Outcome:** a connection sends a notification to chosen members and creates a shared
task under its own name, with limits and repeats recognised.

**Cites:** [integrations/home-assistant.md › Sending a notification](integrations/home-assistant.md#sending-a-notification); [› Creating a task](integrations/home-assistant.md#creating-a-task); [integrations 0004](integrations/decisions/0004-what-an-integration-session-may-do.md); [notifications/spec.md](notifications/spec.md).

**Waits for:** 16.2. **Size:** S. **Task:** [Home Assistant on the server: notifications and tasks under its own name](/tasks/13fe6cb5-8a43-4a82-9059-ab41499ecf33).

### 16.7 AI provider and "Just say it" on the server

**Outcome:** an OpenAI-compatible service or Claude connected by an admin, its key
sealed, and the route that turns one sentence into suggestions, sending only
what the spec lists.

**Cites:** [integrations/ai-provider.md](integrations/ai-provider.md); [integrations 0007](integrations/decisions/0007-ai-provider-and-just-say-it.md); [research](integrations/research/ai-apis.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md).

**Waits for:** 16.2. **Size:** S. **Task:** [AI provider on the server: the connection and "Just say it"](/tasks/6094edf0-9481-4499-8393-8b18041467e3).

### 16.8 Assistant: the MCP server and its actions

**Outcome:** `/mcp` with the 14 actions, brought by the modules, each checked against
the member's permissions and ticked modules; text from outside marked; none
deletes.

**Cites:** [integrations/assistants.md › Actions](integrations/assistants.md#actions); [› Text from outside](integrations/assistants.md#text-from-outside); [integrations 0003](integrations/decisions/0003-assistant-actions.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md).

**Waits for:** 16.4. **Size:** S. **Task:** [Assistant on the server: the MCP server and its actions](/tasks/fc3354fa-c711-49be-a914-8d1101e31779).

### 16.9 Webhooks on the server

**Outcome:** the Webhooks module: events recorded with their change, signed, retried
and given up as the spec says, and none lost in a restart, proved by a test.

**Cites:** [integrations/webhooks.md](integrations/webhooks.md); [integrations 0006](integrations/decisions/0006-webhook-delivery.md); [architecture 0018](architecture/decisions/0018-webhooks-and-home-assistant-later.md); [architecture 0022](architecture/decisions/0022-webhooks-and-connections.md).

**Waits for:** 16.5. **Size:** S. **Task:** [Webhooks on the server: signed, and none lost in a restart](/tasks/8085f327-7748-40b6-80c5-8985c40a2efa).

### 16.10 AI provider and "Just say it" in the web app

**Outcome:** an admin connects, tests and removes the provider; a member types a
sentence and confirms, changes or drops each suggestion, and sees what to do
when the provider fails.

**Cites:** [integrations/ai-provider.md](integrations/ai-provider.md); the screen design.

**Waits for:** 16.3, 16.7. **Size:** S. **Task:** [AI provider in the web app: its settings and "Just say it"](/tasks/4df35ab4-a0a7-436e-a997-cb1034f1a12c).

### 16.11 Assistant in the web app

**Outcome:** the page where a member allows an assistant and ticks its modules,
Account › Assistants, and the "through Claude" line on items.

**Cites:** [integrations/assistants.md › Connecting](integrations/assistants.md#connecting); [spec › What an item was made through](integrations/spec.md#what-an-item-was-made-through); the screen design.

**Waits for:** 16.3, 16.8. **Size:** S. **Task:** [Assistant in the web app: connect one, and see what was made through a connection](/tasks/dc71619b-11d6-4fe8-8420-7d7f2c1cddae).

### 16.12 Webhooks and home or away in the web app

**Outcome:** an admin makes a webhook, tests it and sees its deliveries; each member
chooses whether connections may know they are home.

**Cites:** [integrations/webhooks.md](integrations/webhooks.md); [integrations/home-assistant.md › Who chooses](integrations/home-assistant.md#who-chooses); the screen design.

**Waits for:** 16.3, 16.9. **Size:** S. **Task:** [Webhooks and the home or away choice in the web app](/tasks/0c60d4af-fba9-4b2a-8835-8d85e0a2d5e7).

### 16.13 Mobile app

**Outcome:** "Just say it", the home or away choice and the made-through line in the
mobile app. Connections themselves are managed on the web only.

**Cites:** [integrations/spec.md](integrations/spec.md); the screen design; [mobile-app/ui-guidelines.md](mobile-app/ui-guidelines.md).

**Waits for:** 16.1, 16.5, 16.6, 16.7, 16.8. **Size:** S. **Task:** [Integrations in the mobile app: "Just say it", the home or away choice, and what was made through a connection](/tasks/08fbaff8-dea2-4f71-826e-859fffa46242).

### 16.14 Guides, memory and a try-out

**Outcome:** a guide for each kind of connection, the memory measured with everything
connected against the baseline, and a real Claude connected on the web, on a
phone and on a computer. The try-out with real Claude waits for a server with
this part installed; its steps are in
[integrations/try-out.md](integrations/try-out.md).

**Cites:** [integrations/assistants.md › What it needs](integrations/assistants.md#what-it-needs); [integrations/home-assistant.md](integrations/home-assistant.md); [integrations/webhooks.md](integrations/webhooks.md); [integrations/ai-provider.md](integrations/ai-provider.md); [architecture 0019](architecture/decisions/0019-memory-baseline.md); [guides](guides/README.md).

**Waits for:** 16.10, 16.11, 16.12, 16.13. **Size:** S. **Task:** [Integrations: guides, a memory check and a try-out with real Claude](/tasks/43393b78-c5d1-40ee-8467-20ff072f8870).

### After part 16: places for connections

Home or away (16.5, 16.12 and 16.13) is replaced by
[integrations 0008](integrations/decisions/0008-places-for-connections.md), in the
Initiative [Connections learn which family places a member is at](/work/initiatives/1eaea6b0-2a8b-491f-b514-bab0ec4bf9e6).
**Built** on the server, in the web app and in the mobile app, and released in server 1.31.0
and app 0.13.0 on 2026-12-29. The old choice is gone from both apps.

### After part 16: one switch for a member's location

**Outcome:** On, Paused or Off decides every use of a member's location. People, own
reminders and integrations are chosen under it.

**Parts A, B and C are built, D and E are not.** Decided in
[location 0012](location/decisions/0012-one-location-switch.md), with its
[design](location/design/one-switch.html). On 2026-12-30 the user confirmed the design's 14
numbered choices, and the rule added later for "Share for a while" in app 0.13.0. Each part below
is one Task.

**They reach users in one release.** With the new server alone, today's apps still say that
reminders and connections go on in a pause, and the server stops them. So no release was to be made
from `main` between A and the end of B and C. All three are built now, so one release has
them.

**Running alongside each other:** after A, B and C can run at the same time. D and E can be
written at any time. D is published with the release, E with it or after it.

#### A. Server, contracts and the upgrade

**Scope:** the switch and its route, `location`, `whileNobodySees`, `sendFor` by state and
`location-off`; since when location has been On, which decides what the own track takes; clearing
the own track; new members start Off; a Child given control, and control taken back; the question
about an older yes when nobody sees the member; no turning on from a shared device; telling the
member's own open apps of a change; the upgrade of every combination of today's settings, with its
one-time notice; today's fields and routes for older apps. It owns the generated files: the migration, `openapi.json`
and the Kotlin client. It also adds the texts that both apps share, so that B and C, running side
by side, only add their own.

**Cites:** 0012 › [What the update does](location/decisions/0012-one-location-switch.md#what-the-update-does), [The API](location/decisions/0012-one-location-switch.md#the-api), [Older apps and other sides](location/decisions/0012-one-location-switch.md#older-apps-and-other-sides), [The two tracks stay](location/decisions/0012-one-location-switch.md#the-two-tracks-stay).

**Its own checks:** each row of the update table, on a database from 1.31.0: nobody is seen by
anyone new, and `sendFor` and `sharing` start no phone. What app 0.13.0 is answered in each
state. A paused or off member is `unknown` to a connection, and no webhook is called. A position
taken in a pause is refused for every use, also when it is uploaded after it, and a late upload
doesn't fill a cleared track. With an older yes and nobody, `sendFor` is empty.

**Waits for:** nothing. **Size:** M.

#### B. Web app

**Scope:** the "Your location" tab in place of "Sharing": the switch, turning on with who will
see you, the panels for pausing and turning off, "Share with integrations" under "Who sees
you", the row saying that no phone sends yet, the reminder form while Off or Paused, a Child's
page, and the notices. The guide
[Connect Home Assistant or a script](guides/connect-home-assistant-or-a-script.md), which names the
Sharing tab, and the specs' "With one location switch" sections for what A and B built.

**Cites:** the design's [web screens](location/design/one-switch.html#web).

**Its own checks:** every offer to turn on names who will see the member and can choose
nobody; "Not now" leaves location as it was and keeps a reminder already saved; the end-to-end tests of sharing, reminders and integrations;
English and Polish, light and dark.

**Waits for:** A. **Size:** S.

#### C. Mobile app, for Android and iPhone, with the Play texts

**Scope:** the same screens in the app; "Turn on location" with the disclosure first, saved
only at Continue; the row and the disclosure on a phone that doesn't allow location; check-in
and "Share for a while" while Off or Paused; the service, which stops in every pause and starts at
its end, also when the pause was set elsewhere; on iPhone, no position in a pause, with the wake-ups
kept until its end; the notification for each mix of uses; the listing's text; the specs' "With one
location switch" sections for what it built. On a server from before A it keeps working as today.

**Cites:** the design's [app screens](location/design/one-switch.html#phone-you); [location/android.md](location/android.md#with-one-location-switch); [mobile app 0038](mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md#what-location-0012-replaces); [play-submission.md](location/play-submission.md#from-the-release-with-0012); [mobile-app/ui-guidelines.md](mobile-app/ui-guidelines.md).

**Its own checks:** the disclosure comes before every location prompt, from each place that
turns location on; "Not now" and Back change nothing; nothing is sent while Paused or Off, and
sending starts again after a pause; the screenshots; `LocationJourney` on iPhone.

**Waits for:** A. **Size:** M.

#### D. Privacy policy, in the Project notnullsoft

**Scope:** the policy and the page about deleting an account, in English and Polish, with the
texts from [play-submission.md](location/play-submission.md#the-privacy-policy-with-0012).

**Its own checks:** the names of the switches match the apps' texts in both languages, and
what it says of earlier versions still holds for app 0.13.0.

**Waits for:** nothing to write it; published when the release comes out. **Size:** S.

#### E. Home Assistant's docs, in the Project NotHomeAlone - HomeAssistant

**Scope:** the guide in English and Polish: a paused or off member is unknown, "Everyone who
shares it is out" can't be true meanwhile, and "Ola got home" also starts after a pause at
home, with a way to avoid it. Today's texts and `OLDEST_SERVER_VERSION_WITH_PLACES` also name
server 1.30.0 as the oldest with places. It is 1.31.0, which can be put right at once. The
integration needs no other change.

**Its own checks:** its tests, and the guide's example run against a tracker that goes from
unknown to home.

**Waits for:** nothing for the version; the release for the rest. **Size:** S.

#### The release (the user's)

The new review video, the instructions for reviewers, the listing and the privacy policy, as
[play-submission.md](location/play-submission.md#from-the-release-with-0012) says.
**Waits for:** A to D.

## Left for later

These are not build parts. A later Initiative picks each one up:

- **The native mobile app**, with its push
  ([notifications 0008](notifications/decisions/0008-mobile-app-push.md)),
  [architecture/spec.md › The mobile app](architecture/spec.md#the-mobile-app)
  and [live-updates/spec.md › The mobile app](live-updates/spec.md#the-mobile-app).
  Its foundations are decided in [mobile-app](mobile-app/README.md). Picked
  up by the [Native mobile app](/work/initiatives/0f0fec75-8c9f-4a67-8fba-62a9203f5480)
  Initiative, done.
- **Household devices**
  ([accounts 0007](accounts-and-access/decisions/0007-shared-devices.md)).
- **Later modules**
  ([product 0012](product/decisions/0012-later-modules.md)).
