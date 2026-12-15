# Build plan

The build is split into 13 parts, in the order they're built. Each part
becomes one follow-up Initiative, captured as an Idea in The Office. The
walking skeleton comes first and proves the module contract and the memory
budget with code that stays.

Sizes are rough: **S** is one Task, **M** a few, **L** several. Each part
cites the docs it builds by path. A part's Initiative reads them, and does not
restate them. The CTO agreed this split and order on the
[hand-off Task](/tasks/3b960997-3103-4de6-99a7-6fac02cbcf04) of
[NotHomeAlone: finish spec and design](/work/initiatives/eb30c590-2d94-412f-be35-43f43d5b6a83).

**Running alongside each other:** after part 1, parts 2, 3 and 13 can run at
the same time. After part 4, parts 5, 6 and 7 can. After part 5, parts 8, 9,
10 and 12 can too.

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

## Left for later

These are not build parts. A later Initiative picks each one up:

- **The native mobile app**, with its push question
  ([notifications README › Later: mobile app](notifications/README.md#later-mobile-app)),
  [architecture/spec.md › The mobile app](architecture/spec.md#the-mobile-app)
  and [live-updates/spec.md › The mobile app](live-updates/spec.md#the-mobile-app).
  Its foundations are decided in [mobile-app](mobile-app/README.md).
- **Webhooks and Home Assistant**
  ([architecture 0018](architecture/decisions/0018-webhooks-and-home-assistant-later.md)).
- **Integration sessions**
  ([accounts 0023](accounts-and-access/decisions/0023-integration-session.md)).
- **Household devices**
  ([accounts 0007](accounts-and-access/decisions/0007-shared-devices.md)).
- **Later modules**
  ([product 0012](product/decisions/0012-later-modules.md)).
