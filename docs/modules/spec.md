# Modules spec

Every feature of NotHomeAlone is a module, built into every release and
switched on or off for the whole instance: the contract every module meets and
the rules for switching one. Open questions are in the [README](README.md#open-questions).

## Modules

- The initial modules: [shopping list](../shopping-list/spec.md),
  [notes](../notes/spec.md), [chat](../chat/spec.md),
  [tasks](../tasks/spec.md) and [calendar](../calendar/spec.md); later ones are
  in [product](../product/spec.md#later-modules). [Rewards](../rewards/spec.md)
  was split out of tasks and requires it
  ([0016](decisions/0016-required-modules.md)), and
  [Documents](../documents/spec.md) was added after them all
  ([product 0017](../product/decisions/0017-documents-module.md)).
- A module is code in the monorepo, built into every release; third-party
  plugins are out of scope ([0002](decisions/0002-built-in-modules.md)).
- A server module has four layers and one public `index.ts`
  ([architecture 0004](../architecture/decisions/0004-module-layers.md)).
- A new module is added without changing the others: it brings its own
  definition and web surface ([0001](decisions/0001-module-definition.md)).

## The module contract

Every module meets this checklist ([0001](decisions/0001-module-definition.md));
[0013](decisions/0013-module-contract-as-built.md) records it as built, and
where the code departs from this spec. The platform reads only the module's
definition, which the factory exported from its `index.ts` builds from the
platform's ports, and its web surface; it never imports a module's internals.

**Module definition (server, data plus handlers)**

- [ ] **Key and name**, the name translated in its namespace.
- [ ] **Required modules**, if any: `requires`, the keys of the modules it
  can't work without ([0016](decisions/0016-required-modules.md)).
- [ ] **Permissions:** a default of edit, view or none for each role, Parent
  and Child; no permissions of its own
  ([0010](decisions/0010-permissions-and-role-defaults.md)). A module with
  `adminsOnly`, such as Webhooks, is every admin's and nobody else's, and no
  member's permission on it can be set.
- [ ] **Routes** from the contract table, each with the access level (view or
  edit) it needs ([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md)).
  A GET may instead be `secret-link`, answered with no session to whoever
  holds a secret in its path ([0015](decisions/0015-secret-link-access.md)),
  and any route may ask for `admin`
  ([architecture 0022](../architecture/decisions/0022-webhooks-and-connections.md)).
  A route refuses an integration session unless it is marked
  `openToConnections`, which only a view route may be; it then answers shared
  items only
  ([integrations](../integrations/api.md#which-routes-a-connection-may-call)).
- [ ] **Made through:** its repositories tell the platform's `madeThrough` of
  each item they add, change and remove, and its answers carry `addedThrough`
  and `changedThrough`
  ([integrations](../integrations/spec.md#what-an-item-was-made-through)).
- [ ] **Live update event types** that reach screens, with the item-shown and
  item-hidden events for its private items; each event's audience is given
  when it is published
  ([live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md),
  [0003](../live-updates/decisions/0003-permission-filter.md)).
- [ ] **Notification types**, with the member's settings for them, and its
  reminders' moments ([notifications](../notifications/spec.md)). For each
  type:
  - a kebab-case `name`, and a `titleKey` and optional `bodyKey` in the
    module's namespace, in English and Polish;
  - the `members` audience only; `admins` is the platform's;
  - `itemVisibleTo` when the module has private items;
  - a `withdraw` call when an item is deleted or made private
    ([notifications 0004](../notifications/decisions/0004-delivery-as-built.md)).
- [x] **Today cards:** `todayCards`, each `{ key, reads }`
  ([product 0011](../product/decisions/0011-across-modules.md),
  [Today cards](#today-cards)).
- [ ] **Search:** its results in the search across modules
  ([product 0014](../product/decisions/0014-module-contract-needs.md)).
- [ ] **Link target,** when other modules link to its items: one
  `linkTarget`, which given a member and an item id answers the item's title
  and path, or nothing if the member can't see it
  ([0008](decisions/0008-links-between-modules.md),
  [0017](decisions/0017-links-as-built.md)).
- [ ] **Settings:** family settings (set by admins) and member settings.
- [ ] **Part switches**, declared when the module has parts; switching them
  comes later ([product 0013](../product/decisions/0013-accounts-modules-platform-candidates.md)).
- [ ] **Member-removed handler** ([0012](decisions/0012-removed-member-handler.md)).
- [ ] **Member change hooks**, when the module works something out from a
  member: `memberTimeZonesChanged` and `memberProfilesChanged`;
  `accessLost`, when the module lets anyone in with no session; and
  `permissionChanged`, when it works something out from who may see what
  ([0014](decisions/0014-member-change-hooks.md)).
- [ ] **Delete-data handler** ([0006](decisions/0006-data-of-a-switched-off-module.md)).
- [ ] **Hourly chores**, when the module does work of its own on a schedule,
  such as deleting what is past its time: `hourlyChores`, each
  `{ name, run }`, run with the platform's chores every hour whether the
  module is on or off.
- [ ] **Audit events**, only for the few its spec names, such as a Parent
  deleting a Child's location history: recorded through the platform's
  `audit` port, in the transaction of the change, with their types and
  details in the contracts' audit log.

**Web surface (registered under the same key)**

- [ ] Navigation entry, screens, Today card and settings screen.
- [ ] **Item action,** when it offers an action on other modules' items, such
  as chat's "Send to chat": one `itemAction` with a label, an icon, the
  permission it `needs` and the dialog it opens. The shell routes it and never
  names the module. An action that takes private items will say so; that is
  decided, not built yet
  ([0018](decisions/0018-item-actions-through-the-shell.md)).
- [ ] **New event form,** filled by Calendar for other modules' screens: the
  web surface's `newEvent`, and `ModuleEntry.newEvent` in the Android app. The
  shell routes it, and the screen never names Calendar
  ([0020](decisions/0020-new-event-through-the-shell.md),
  [mobile-app 0031](../mobile-app/decisions/0031-new-event-form-through-the-shell.md)).

**Shared packages and data**

- [ ] Routes and event shapes in `packages/contracts`, so the mobile app gets
  them from the OpenAPI file
  ([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md#how-a-native-mobile-app-uses-it)).
- [ ] Its own translation namespace in `packages/translations`.
- [ ] Its own tables with `family_id`
  ([architecture 0010](../architecture/decisions/0010-family-key.md)) and its
  migrations, run at start whether it is on or off.

**Its spec states**

- [ ] Where it departs from the default meaning of edit and delete, and
  whether it shares items with chosen members
  ([0011](decisions/0011-edit-and-delete-default.md)).
- [ ] The modules it requires, and which of its parts need another module,
  hidden while that one is off
  ([0016](decisions/0016-required-modules.md)).

## Permissions and items

- A member has edit, view or none per module, starting from their role's
  default; a Parent changes a Child's and an admin anyone else's, on the
  member's page ([0010](decisions/0010-permissions-and-role-defaults.md),
  [accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md),
  [0013](decisions/0013-module-contract-as-built.md)). Role-only actions
  are in the [role table](../accounts-and-access/spec.md#roles-and-permissions).
- By default, every change to a shared item needs edit, and deleting it is for
  its owner, a Parent or an admin
  ([0011](decisions/0011-edit-and-delete-default.md)).
- **None** hides the module from that member everywhere: navigation, Today,
  search, notifications; its links show "Not available" and its routes answer
  403 `module-permission-too-low`
  ([0013](decisions/0013-module-contract-as-built.md)). There is no personal
  hide ([0009](decisions/0009-none-hides-the-module.md)).
- When a member is removed, the platform calls every module's member-removed
  handler, switched off or not, in one transaction: private items go, shared
  items, messages and history stay under the name marked removed. Private
  files are removed after the commit
  ([0012](decisions/0012-removed-member-handler.md)).
- When a member's time zone or the family's changes, when a member is added
  to the family, or when a member's profile birthday changes, accounts calls
  every module's matching hook, switched off or not, in the change's
  transaction; the module re-syncs from what it reads now
  ([0014](decisions/0014-member-change-hooks.md)).
- When a member's permission on a module becomes none, or the module is
  switched off, the platform calls the module's `accessLost` hook in the same
  transaction, so a secret link it handed out stops at once
  ([0014](decisions/0014-member-change-hooks.md),
  [0015](decisions/0015-secret-link-access.md)).

## Links between modules

From [0008](decisions/0008-links-between-modules.md), as built in
[0017](decisions/0017-links-as-built.md):

- A stored link holds only the target module's key and the item's id. A
  module that stores links resolves them through `ModulePlatform.links`,
  never by importing the other module.
- A link is resolved for the member on every read, never stored: `available`
  with the item's title and path, `switched-off`, or `not-available`. The
  last two carry no title. Switched back on, every link to a module works
  again.
- The platform checks, in order: the module has a link target, the module is
  on, the member's permission isn't none; then it asks the module's
  `linkTarget`. A path is only ever a path of this app.
- Shopping list, notes (shared notes only), tasks and calendar (an event or a
  whole series) are link targets; chat and rewards aren't.
- The web shows a link with the design system's `ItemLink`: a chip that opens
  the item, or muted text, "*Module* is switched off" or "Not available".

## Today cards

A module shows a summary of its own on the Today screen
([product 0011](../product/decisions/0011-across-modules.md)).

- **Server:** the definition's `todayCards` lists `{ key, reads }`. The `key`
  is kebab-case and unique within the module. `reads` names the module's own
  routes the card calls. The registry refuses to start when a key is not
  kebab-case or repeats, or when a `reads` entry is not one of the module's
  own registered routes, or is not a GET with view access (a `secret-link`
  GET is refused). A card adds no route.
- **Web:** the surface's `todayCard` is the card's component. Today shows the
  cards of the modules that are on and where the member's permission is not
  none, in navigation order. A module without a card keeps its link card
  below them. Today imports no module.
- **Android:** a module's `todaySection` gives Today its state, rows, options
  and status line instead of a card, and its `todayAdding` what can be added
  from Today's dock. Today draws the sections in their `order` and says
  "Nothing for today" when all are empty
  ([mobile app](../mobile-app/spec.md#navigation)).
- **Access:** a card reads only its module's own routes, which the route gate
  already checks. It has no access rule of its own.
- **Live:** a card stays current through the module's `liveQueries`, with no
  events of its own
  ([live updates](../live-updates/spec.md)).
- **States:** each card has loading, empty and error states, the error with
  "Try again". It has English and Polish texts.

Each module's card is in its own spec: [calendar](../calendar/spec.md#today-card),
[tasks](../tasks/spec.md#today-card),
[shopping list](../shopping-list/spec.md#today-card),
[chat](../chat/spec.md#today-card). The screen is in the
[design system](../design-system/spec.md#family-name-screens).

## Switching a module on or off

- **New instance:** every module is on
  ([0005](decisions/0005-modules-on-in-a-new-instance.md)). A module never
  switched has no switch row and is on, so one added by a later release
  starts on too ([0013](decisions/0013-module-contract-as-built.md)).
- **Who:** admins only, with a recent sign-in, recorded in the audit log
  ([0004](decisions/0004-who-switches.md)) once part 4 builds it.
- **Restart:** none; the switch takes effect at once. Every module is always
  loaded and migrated ([0003](decisions/0003-switching-at-run-time.md)).
- **While a module is off** ([0003](decisions/0003-switching-at-run-time.md)):
  - its routes answer 404 `application/problem+json` with the problem type
    `module-switched-off`, to everyone and before sign-in is checked
    ([0013](decisions/0013-module-contract-as-built.md));
  - its navigation entry, Today cards, search results and notifications
    disappear, and its live update events aren't sent;
  - its scheduled reminders are skipped, not caught up later;
  - parts of other modules that need it are hidden, and the modules that
    require it are off too ([0016](decisions/0016-required-modules.md));
  - links into it show "*Module* is switched off" and can't be opened, and
    actions that would make one are hidden
    ([0008](decisions/0008-links-between-modules.md)).
- **Clients:** `GET /api/v1/modules` returns each module with whether it is on,
  the calling member's permission and `requires`, the keys of the modules it
  requires (`[]` for none); a live `module-switched` event tells open clients
  when a module is switched ([0003](decisions/0003-switching-at-run-time.md),
  [0016](decisions/0016-required-modules.md)).
- **Data** ([0006](decisions/0006-data-of-a-switched-off-module.md)): kept,
  hidden, with no time limit, and in backups. Switched back on, the module
  shows it as it was.
- **Deleting a module's data**: an admin action, only on a switched-off
  module, confirmed, with a recent sign-in and recorded in the audit log. The
  module's delete-data handler removes its rows; files go after the commit.

## Required modules

From [0016](decisions/0016-required-modules.md), which supersedes
[0007](decisions/0007-no-module-dependencies.md):

- A module definition may declare `requires`, the keys of the modules it
  needs. At start-up the registry checks that each is a registered module and
  that no module requires itself, directly or through others.
- **Switching on** a module while a module it requires is off is refused with
  409 `module-requires-module`; the problem's `reasons` are the required keys
  that are off.
- **Switching off** a module also switches off every module that requires it,
  transitively, in the same transaction. Each one switched off has its
  `accessLost` hook called, gets its own audit log row and sends its own live
  `module-switched` event.
- **Switching on never cascades:** switching a module on switches no other
  on. Turning Tasks back on leaves Rewards off until an admin switches it on.
- **The cascade is never silent.** In Settings › Modules (Settings › Family in
  the mobile app), switching off a
  module others require opens a confirm dialog naming every module that will
  go off with it. While a required module is off, the switch of a module that
  needs it is disabled and says so, such as "Needs Tasks".
- Rewards requires Tasks ([rewards](../rewards/spec.md)); no other module
  requires one.
