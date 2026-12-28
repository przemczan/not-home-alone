# 0013: The module contract as built

The module contract holds in code: the shopping list, the first module, is
built only through it and switches off and on end to end. This records the
contract as the walking skeleton built it, and where it departs from the
[spec](../spec.md).

- **Status:** agreed, 2026-12-12, in [Shopping list core through the module contract, and the modules ADR on the contract as built](/tasks/6b0fc710-8450-4737-94cb-ee7f43d564c0).

## Context

The spec's [module contract](../spec.md#the-module-contract) and
[0001](0001-module-definition.md) were decided before any code. The
[README](../README.md) handed one Prototype question to the build: does the
contract hold up in code, with one module switched on and off end to end?
Part 1 of the [build plan](../../build-plan.md#1-walking-skeleton) answers it
with the shopping list's core: shared lists, and items added by name and
ticked or unticked.

## Decision

**The contract holds.** The shopping list touches nothing of the platform but
its definition, its web surface, its contracts, its translation namespace and
its migration. Playwright shows an admin switching it off in Settings ›
Modules: another member's open screen loses the navigation entry and shows the
switched-off state without a reload. Switched back on, the entry comes back
and the lists and items are as they were (`e2e/shopping-list-switch.spec.ts`).

**The definition** (`apps/server/src/platform/modules/module-definition.ts`).
A module's `index.ts` exports one `ModuleFactory`: its composition root. The
platform calls it with its ports, the database, the clock, the live events
publisher, the file storage, the notifications port, the reminders port, the
members port and the time zones port (`ModulePlatform`), and it answers the `ModuleDefinition`.

| Field | Part 1 |
|---|---|
| `key`: kebab-case and unique; also the translation namespace | filled |
| `nameKey`: the name's key in that namespace | filled |
| `roleDefaults`: edit, view or none for Parent and Child | filled |
| `routes`: each route's contract with its handler, from `moduleRoute` | filled |
| `eventTypes`: the live event types it may publish, from `defineLiveEvent` | filled |
| `memberRemoved` and `deleteData`: run in the platform's transaction, returning the files to remove after the commit | filled; `memberRemoved` called on every removal, `deleteData` called by `ModuleDataDeletion`, which has no caller yet |
| `notificationTypes`: `name` (kebab-case), `titleKey`, optional `bodyKey`, `audience` (`members` or `admins`), optional `itemVisibleTo` and `nextReminders` | filled; `nextReminders` declared by no module, Tasks deliberately having none ([tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)) ([notifications 0004](../../notifications/decisions/0004-delivery-as-built.md), [0006](../../notifications/decisions/0006-reminders-as-built.md)) |
| `todayCards`: `key` (kebab-case, unique in the module) and `reads`, the module's own GET routes with view access the card calls | filled by calendar, tasks, shopping list and chat; checked at start-up (see the update of 2026-12-16 below) |
| `search`: the module's items holding the words, as an assistant may be told of them | filled by calendar, tasks, shopping list, notes, chat, documents and location; read by an assistant's `find` ([integrations](../../integrations/assistants.md#actions)) |
| `assistant`: the module's actions for assistants, and the kinds of item `read` opens | actions filled by calendar, tasks, shopping list and notes, readers by those, chat and documents |
| `settings`, `partSwitches` | typed, optional and empty; nothing reads them yet |
| `linkTarget`: one per module, resolving an item id for a member | filled by shopping list, notes, tasks and calendar ([0017](0017-links-as-built.md)) |

The web surface (`apps/web/src/shell/surfaces.ts`, `WebSurface`) fills `key`,
`navLabelKey`, `routes`, `liveQueries` and `todayCard`. `settingsScreen`
stays empty until the first module with settings.

**Notifications.** `ModulePlatform.notifications` has three calls: `notify`, which
sends a notification of a declared type to chosen members, `withdraw`,
which takes back an item's notifications, and `markRead({ moduleKey, itemIds,
memberId })`, which marks one member's unread rows of those items read and
tells them only when a row changed (chat marks mentions and conversations read
as the member reads). A type's full name is
`<moduleKey>.<name>`, its texts are keys in the module's namespace, and only
the platform may declare an `admins` type. A module never touches notification
rows ([notifications 0004](../../notifications/decisions/0004-delivery-as-built.md)).

**Reminders.** `ModulePlatform.reminders` has two calls, each taking the
module's own transaction so the rows roll back with its change:
`replaceForItem(tx, { moduleKey, itemId, memberIds?, reminders })`, which
replaces an item's reminders (each a member, one of the module's own
`members` types, a moment in UTC, and optional params and link), and
`removeForItem(tx, { moduleKey, itemId, memberIds? })`. A repeating item
stores only its next occurrence: the type's `nextReminders({ tx, familyId,
itemId, memberId, after })` answers the next one's reminders when the
member's last is used up. The platform deletes a removed member's and a
deleted module's reminders itself
([notifications 0006](../../notifications/decisions/0006-reminders-as-built.md)).

**Members.** `ModulePlatform.members` lets a module apply its own rules about
people, such as who a task may be given to
([tasks 0009](../../tasks/decisions/0009-tasks-core-as-built.md)). It has four
calls, read from accounts and `ModulePermissions` at each call:
`find(memberId)`, a member's id, display name, role and birthday, or nothing
for a removed or unknown member; `list()`, every member not removed;
`parents()`, the family's Parents who aren't removed; and
`permissionFor({ memberId, role, isAdmin }, moduleKey)`, the member's
permission on a module. `parents()` is for "to every Parent" delivery, such as
a task waiting for approval ([tasks 0011](../../tasks/decisions/0011-approval-and-points-as-built.md)),
and rewards reuses it. Like the others it takes no transaction, and the
platform already drops members whose permission on the module is none, so a
module need not filter them. A member (`ModuleMember`) carries
`displayName`, which a module may keep as it was at the time, as chat's
notifications do for the author, and `joinedAt`, when the member joined the
family (from `members.created_at`), where chat's unread starts for a member who
never read a conversation. It also carries `birthday: { day, month, year? } | null`, taken from the profile
([accounts 0020](../../accounts-and-access/decisions/0020-profile-birthday.md)):
`null` when unset, and `year` only when the member gave it. It is a date with
no time zone, and the calendar's birthdays read it
([calendar 0010](../../calendar/decisions/0010-birthdays-as-built.md)). It stays generic: later parts add what they need. A module still never reads accounts' tables, and
its handlers check their finer rules after the route gate.

**Time zones.** `ModulePlatform.timeZones` has one call, `family(tx)`, which
answers the family's IANA time zone: the one set in Settings, otherwise the
server's. It reads through the caller's transaction, as the reminders port
writes, so a module that dates something by the family's wall clock reads the
zone and writes the result in one transaction. Recurring tasks read "today"
with it ([tasks 0010](../../tasks/decisions/0010-recurring-as-built.md)). A
member's own zone and a hook for its change come with task reminders, not
before.

**Update, 2026-12-13** ([tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)):
task reminders added three things to the contract.
`timeZones.ofMember(tx, memberId)` answers the member's own zone, else the
family's ([accounts 0025](../../accounts-and-access/decisions/0025-member-time-zone.md)),
through the caller's transaction. `ModuleDefinition.memberTimeZonesChanged?`
takes the `ModuleDataContext` and `memberIds` and re-times these members'
future reminders; it is called when the member's own zone or the family zone
changes. Accounts calls it for the member whose zone changed, and the
family-settings change of the family zone calls it for every member, since the
family zone is an input to anyone's reminders. It promises nothing about which
zone changed, and re-syncing is idempotent. `WebSurface.notificationSettings?` is a component Account ›
Notifications renders at the top of that module's card; the platform owns none
of its rules, and `settings` and `settingsScreen` stay for family-level
settings.

**Update, 2026-12-14** ([0014](0014-member-change-hooks.md)): next to
`memberTimeZonesChanged`, `ModuleDefinition.memberProfilesChanged?` takes the
`ModuleDataContext` and `memberIds` and re-syncs what a module works out from
these members' profiles. Accounts calls it, in the change's transaction, when
a member is added to the family and when a member's profile birthday changes.
It promises nothing about what changed, and re-syncing is idempotent.
Calendar re-times birthday reminders with it.

**Update, 2026-12-14** ([0015](0015-secret-link-access.md),
[0014](0014-member-change-hooks.md)): a route's access may also be
`secret-link`, a GET answered with no session to the holder of a secret in its
path; the gate checks the switch and then lets it through with no caller.
`ModuleDefinition.accessLost?` is called in the change's transaction when a
member's own permission on the module is set to none, and with a null member
when the module is switched off; it ends what lets someone in with no session.
Calendar's iCal feed uses both.

**Update, 2026-12-14** ([chat 0010](../../chat/decisions/0010-conversations-and-messages-as-built.md)):
`DataRemoved`, which `memberRemoved` and `deleteData` answer, may carry an
optional `afterCommit`. It is the work a module does once its data change has
committed, such as publishing its live events, which must never go out for a
change that rolled back. The platform runs it after the commit and before the
files are unlinked, for member removal (`MemberRemoval`) and module data
deletion (`ModuleDataDeletion`) alike. The change stands whatever it does: one
that throws is logged and never stops the others
(`platform/modules/after-commit.ts`). Chat publishes its removal events from
it. Chat also adds no port: it reads members through its own
`ports/members.ts`, filled from `ModulePlatform.members`, with `find` telling
a removed member from an active one, which closes a direct message.

**Update, 2026-12-14** ([chat 0013](../../chat/decisions/0013-files-as-built.md)):
two additions let a module keep files. `ModulePlatform.uploads` is a
`ModuleUploads` with one call, `claim(tx, { familyId, memberId, fileIds })`. It
answers each file's `StoredFile` or the ids it refuses, and claims all or none.
Only the member's own finished, unexpired upload in that family, whose file is
still stored, can be claimed. The claim deletes the `uploads` rows in the
caller's transaction, so a file is claimed once and a rollback releases it. An
avatar has no upload row, so it can never be claimed.
`ModuleDefinition.files?` is a `ModuleFiles`: `owns(context, fileId)`, which
makes the generic `/api/v1/files/:fileId` answer 404 for the module's files, on
or off, and `storageUse(context)`, which answers `{ memberId, bytes, fileCount }`
per member, removed ones too, for Settings › Files. Both are read whether the
module is on or off.

**Update, 2026-12-14** ([chat 0014](../../chat/decisions/0014-images-and-video-as-built.md)):
`ModulePlatform.media` is a `ModuleMedia` with one call, `prepare(source,
store)`. It holds the server's one media slot, shared with avatars, makes an
image's upright original and its WebP copies, or a video's stripped original and
poster copies, and hands each file it made to `store`. It answers `plain`,
`image` or `video`, and never throws for a file's content. It throws
`MediaProcessingBusy` when the slot stayed taken for 30 seconds, which a module
answers as 503 with `Retry-After`. `ModulePlatform.uploads` gained `check`,
which answers like `claim` but claims nothing, so a module can prepare before
its transaction.

**Update, 2026-12-16** ([0017](0017-links-as-built.md)): link targets are
built. `linkTargets` became one optional `linkTarget` per module, a
`ModuleLinkTarget` whose `resolve({ familyId, member, itemId })` answers the
item's title and path, or nothing. `ModulePlatform.links` is a `ModuleLinks`
with one call, `resolve(member, link)`, which a module that stores links uses
to show another module's item. It checks the target, the switch and the
member's permission before it asks the module, and is synchronous with no
`tx`, reading through the caller's open transaction on the shared connection.

**Update, 2026-12-16** ([modules spec](../spec.md#today-cards)): Today cards
are built. A module's `todayCards` is a list of `ModuleTodayCard`, `{ key,
reads }`, and `assertTodayCardsValid` in `ModuleRegistry` refuses start-up
when a key isn't kebab-case or repeats within the module, or a `reads` entry
isn't one of the module's own registered routes, or isn't a GET with view
access (a `secret-link` route is refused). Calendar, tasks, shopping list and
chat each declare one card. No server route was added: a card calls routes the
module already has, behind the route gate. On the web, `WebSurface.todayCard`
is a `ComponentType<TodayCardProps>`, and Today renders the cards of visible
modules in navigation order, with a link card for each visible module without
one.

**Update, 2026-12-20** ([location 0007](../../location/decisions/0007-live-position-and-locate-now.md)):
`ModulePlatform.appPush` is a `ModuleAppPush` with one call, `send({ memberId,
namespace, titleKey, params?, link, tag, action })`, for a push to a member's
mobile app outside the notification types: no switches or quiet hours, not in
the in-app list, never emailed. It goes through web push's sender and queue to
the member's `mobile-app` registrations only, its title in their language,
with high urgency and a TTL of 2 minutes, and answers at once how many it
queued: 0 for none or a disabled member. Location's "locate now" uses it.

**Update, 2026-12-27** ([location 0011](../../location/decisions/0011-reminders-at-a-place.md)):
`ModulePlatform.appSessions` is a read-only `ModuleAppSessions` with one call,
`liveOf(memberId)`: the ids of the member's app sessions that haven't ended.
`app.ts` wires it to accounts, so no module imports accounts. Location's
reminders use it to tell a phone whose app is too old from no phone at all.

**The registries.** There are two lists, one per side:

- `apps/server/src/modules.ts` lists the server's modules, and it is the only
  file that imports a module's `index.ts` for the platform.
- `apps/web/src/surfaces.ts` lists the web surfaces, in navigation order.

`ModuleRegistry` checks every definition when the server starts: unique keys,
routes that name their own module with view or edit, and event types of the
form `<key>.<name>`. The server also refuses to start if the contracts'
`routeTable` has a module route that no registered module serves.

**The route gate** (`ModuleRouteGuard`) checks each module route in this order:

1. **Switch:** the module is off: 404 `module-switched-off`, for everyone,
   signed in or not, admins included.
2. **Sign-in:** signed out: 401 `sign-in-required`.
3. **Permission:** `none`, or `view` on an `edit` route: 403
   `module-permission-too-low`.
4. **Recent sign-in:** only for a route marked `recentSignIn`.
5. **Handler:** the module's own code. A row of another family answers 404
   `not-found`.

**Live update events.** A module defines its event types in
`packages/contracts` with `defineLiveEvent`, ids only, and lists them in
`eventTypes`. Its composition root gets the `LiveEvents` port. The module
publishes in its change's transaction: the event is kept for the webhooks that
want it there, and sent live after the commit
([architecture 0022](../../architecture/decisions/0022-webhooks-and-connections.md)).
It gives each event's audience when it publishes: `{kind: "module"}` for everyone with view, or `{kind: "members"}`
for chosen members. The permission filter drops every event of a module that
is off, and every event for a member whose permission is `none`. Every
shopping-list event goes to `{kind: "module"}`, since every list is shared in
this part. The calendar publishes `calendar.event-created`, `event-changed`,
`event-deleted` and `event-shown`, ids only: a private event's to
`{kind: "members"}` with its owner alone, a shared event's and sharing's to
`{kind: "module"}`
([calendar 0008](../../calendar/decisions/0008-events-core-as-built.md)).
On the web, `liveQueries` maps each event type to the query keys it
makes out of date. The shell invalidates them and the screens refetch; nothing
is patched from an event.

**Migrations always run.** The platform's tables and every module's
`adapters/sqlite/schema.ts` share one drizzle-kit history in
`apps/server/drizzle/`. The server applies it before it listens, whatever a
module's switch says, so switching a module on never waits for a migration.
Every module table has a non-null `family_id`, and its indexes start with it.

**The translation namespace** is the module's key: one file per language,
`packages/translations/locales/<language>/<key>.json`, registered in
`packages/translations/src/index.ts` and in the web app's `ns` list. A test
checks that every language has the same keys. Shell-wide texts, such as a
failed request's error, stay in `common`.

### Departures from the spec

1. **Role defaults only, until part 4; built since.** The spec says admins
   change a member's permission per member. Part 1 built only the role's
   default. `ModulePermissions` is the one place every check asks, so
   [part 4](../../build-plan.md#4-accounts-and-access) added the changes per
   member there and nothing else moved: a member's permission is the one set
   for them, otherwise their role's default. A Parent sets a Child's and an
   admin anyone else's, in the Permissions section of the member's page
   ([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
   `member_module_permissions` holds a row only where a member differs from
   the default, so setting the default again removes it and the member follows
   later changes to the defaults. A change applies at once: the route gate,
   `GET /modules` and the live-updates filter, replay included, read it from
   memory, and the member gets `permissions-changed` for each changed module.
   Each save writes one `member.permissions-changed` audit entry. Being an
   admin still adds nothing by itself; an admin set to `none` on a module loses
   it like anyone else.
   Built in [Permissions per module for each member](/tasks/f1baeca9-860c-46b0-a975-f675d7e02700).
2. **No row means on.** `module_switches` holds a row only once an admin has
   switched a module. A module with no row is on. This meets
   [0005](0005-modules-on-in-a-new-instance.md) for a new instance, and it
   also starts a module added by a later release as on, which 0005 doesn't
   cover.
3. **403 `module-permission-too-low` for `none`.** The spec says only that the
   routes of a module with none "refuse" the member. As built, they answer
   403, the same as view on an edit route. The module's existence is no
   secret: every release has the same modules
   ([0002](0002-built-in-modules.md)). The navigation, Today and search still
   hide it ([0009](0009-none-hides-the-module.md)).
4. **The switch comes before sign-in.** A signed-out caller of a switched-off
   module gets 404 `module-switched-off`, not 401. Which modules are off is no
   secret either, and checking the switch first makes "off" answer the same
   for everyone, as [0003](0003-switching-at-run-time.md) says.
5. **The definition is built by a factory.** [0001](0001-module-definition.md)
   says `index.ts` exports the definition itself. As built, it exports a
   function of the platform's ports. A module needs its database, clock and
   live events publisher to build its handlers, and tests hand it spies
   without reaching into its internals.
6. **The audience is given when publishing, not declared.** The spec's
   checklist has each event type declared "with its audience". As built, the
   definition lists only the event types, and each publish gives its audience.
   One type, such as an item changed on a private list, can then reach the
   list's members or everyone with view. The item-shown and item-hidden
   events ([live-updates 0003](../../live-updates/decisions/0003-permission-filter.md))
   arrived with the first private items, notes: `notes.note-shown` when an
   owner shares a note and `notes.note-hidden` when they make it private
   again, each to everyone with view
   ([live-updates spec](../../live-updates/spec.md#notes-events)).
7. **`deleteData` exists, but nothing calls it yet.** The admin's "delete this
   module's data" action is in no part of the build plan yet. The platform's
   `ModuleDataDeletion.delete(moduleKey)` is ready for it: it runs the module's
   `deleteData` and deletes the platform's rows of the module, its
   notifications, in one transaction, then unlinks the files after the commit. `memberRemoved`
   is called: when a member leaves or is removed
   ([accounts 0014](../../accounts-and-access/decisions/0014-leaving-and-removing.md)),
   `MemberRemoval` (`platform/modules/member-removal.ts`) calls every
   registered module's handler, switched off or not, in the removal's
   transaction, then deletes the member's permissions, bar, notifications and uploads and records
   the files the handlers name for deletion; they are unlinked after the
   commit. Module tables point at `members` with foreign keys, so removal
   keeps the removed member's row, cleared and marked removed. The shopping
   list's handler deletes nothing; notes' is the first that deletes rows: it
   deletes the removed member's private notes and keeps their shared ones,
   which show under their name marked removed
   ([0012](0012-removed-member-handler.md)).
8. **Switches are audited from the handler, not from the event.** Switching
   publishes a `ModuleSwitched` domain event, but the audit log
   ([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md))
   doesn't subscribe to it: an entry needs the request's IP and user agent,
   which only the `switchModule` handler has. The handler writes the
   `module.switched` entry itself ([0004](0004-who-switches.md)).

**Update, 2026-12-24** ([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)):
two ports let a module fetch from an address a member typed and keep that
address secret. `ModulePlatform.outgoingFetch` answers a file or why there is
none, and reaches public addresses only, unless an admin listed the host.
`ModulePlatform.seals.of(moduleKey)` is a `ModuleSeal` with `seal(text,
context)` and `open(sealed, context)`: its key is the module's own, derived
from the instance's secret key, which the module never gets.

## Reasons

- The type checker and the registry's start-up checks enforce the checklist:
  a module that leaves out a required field, names another module's routes or
  publishes an undeclared event doesn't build or doesn't start.
- One gate for every module route, and one filter for every live event, keep
  the switch and the permissions out of the modules' own code: the shopping
  list has no `if (switchedOn)` anywhere.
- A factory keeps the platform's ports explicit, as the composition root's
  only inputs, and keeps the module's layers free of the platform's internals
  ([architecture 0004](../../architecture/decisions/0004-module-layers.md)).
- Giving the audience when publishing matches how the module decides who may
  see a change: a property of the item, not of the event's type.

## Alternatives rejected

- **A definition exported as a plain value, with the ports reached by
  import:** modules would import platform singletons, and tests couldn't
  swap them.
- **An audience declared per event type:** one type would need a twin for
  private items, and the module would still have to pick which one to send.
- **404 for a member with none, as if the module didn't exist:** it hides
  nothing, since every release has the same modules, and it makes a
  permission problem look like a missing route.
- **Migrating a module only when it is switched on:** a switch would wait on
  a migration, and a failed one would leave a module half on.
