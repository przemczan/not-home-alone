# 0014: Modules hear of member changes through one hook per kind of change

A module that works something out from a member hears of a change to that
member through a hook in its definition. Each hook has its own triggers.
Accounts calls it in the change's transaction, and the module re-syncs from
what it reads now.

- **Status:** agreed, 2026-12-14, in [Calendar: default, per-event and birthday reminders](/tasks/08259232-d2d4-43c5-99aa-61b4b8e7e3f2).

## Context

Modules store things worked out from a member: task reminders timed in the
member's zone ([tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)),
and calendar birthday reminders timed from the profile birthday
([calendar 0005](../../calendar/decisions/0005-reminders.md),
[calendar 0011](../../calendar/decisions/0011-reminders-as-built.md)). The
member belongs to accounts, so a module learns of a change only if accounts
tells it. Two hooks existed: `memberRemoved`
([0012](0012-removed-member-handler.md)) and `memberTimeZonesChanged`
([0013](0013-module-contract-as-built.md),
[tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)). Birthday
reminders need a third, for a member who joins and for a birthday that
changes.

## Decision

The hooks on `ModuleDefinition` that react to member changes:

- **`memberRemoved(context)`**, required: deletes a removed member's private
  items and keeps the shared ones ([0012](0012-removed-member-handler.md)).
- **`memberTimeZonesChanged?(context)`**: re-times these members' future
  reminders. Called for the member when their own zone changes in their
  profile, and for every member when the family zone changes
  ([0013](0013-module-contract-as-built.md),
  [accounts 0025](../../accounts-and-access/decisions/0025-member-time-zone.md)).
- **`memberProfilesChanged?(context)`**, new: re-syncs what the module works
  out from these members' profiles. Called when a member is added to the
  family (the first admin's set-up, a member an admin adds, a member who
  joins with an invitation by password, passkey or SSO), and when a member's
  profile birthday is set, changed (day, month or year) or removed
  ([accounts 0020](../../accounts-and-access/decisions/0020-profile-birthday.md)).
  A profile change that leaves the birthday as it was calls nothing.
  The context is `ModuleDataContext` with `memberIds`.
- **`accessLost?({ tx, familyId, memberId })`**, new: ends what lets someone
  reach the module's data with no session, such as the calendar's feed link
  ([0015](0015-secret-link-access.md),
  [calendar 0003](../../calendar/decisions/0003-feed-secret-link.md)). A
  `memberId` is a member whose effective permission on the module became
  `none`; `null` means the module was switched off, for everyone. It is
  called synchronously, in the same transaction as the change, so the access
  stops at once and a hook that throws rolls the change back. Today it is
  called in two places: when a member's own permission is set to none
  (`ModulePermissions.setFor`), and when the module is switched off
  (`ModuleSwitches.switch`, with `memberId` null). Removal stays with
  `memberRemoved`.
- **`permissionChanged?({ tx, familyId, memberId })`**, added in
  [Location: module, tables and who sees whom](/tasks/2d8f41e8-2a87-4d67-ab16-73b5f8250b42):
  re-syncs what the module works out from who may see what, such as
  Location's sharing periods
  ([location data](../../location/data.md#tables)). Called for every change
  of a member's own permission on the module, to any level, in the same
  transaction (`ModulePermissions.setFor`), after `accessLost`. The
  permissions held in memory are set before either hook runs, so a hook reads
  the new ones, and are set back if the change rolls back.

How each hook is built:

- **Through a port, with a platform adapter.** Accounts calls its own port
  (`MemberProfilesChanged`, `MemberTimeZonesChanged`); the platform's adapter
  (`MemberProfilesChange`, `MemberTimeZonesChange`) calls the hook of every
  module, switched off or not. Accounts never reads the module registry.
- **In accounts' transaction of the change,** on the connection accounts'
  transactions run on. A hook that throws rolls the change back: the member
  isn't added, the birthday isn't changed.
- **Idempotent re-sync from current state.** A hook promises nothing about
  what changed. The module reads the profiles or zones as they are now and
  makes its rows match; called twice, it does nothing more. It is never a
  diff.
- **Kept apart.** `memberProfilesChanged` and `memberTimeZonesChanged` are
  separate hooks.

Calendar uses `memberProfilesChanged` to re-time birthday reminders
([calendar 0011](../../calendar/decisions/0011-reminders-as-built.md)).

Calendar uses `accessLost` to end feed links
([calendar 0013](../../calendar/decisions/0013-ical-feed-as-built.md)). A link
ended this way stays ended when access returns.

**Paths that don't exist yet.** Role defaults are static in `ModuleDefinition`
and a member can't change role, so no change of a role's default or of a
member's role makes a permission none today. Any future path that makes a
member's effective permission none, such as editable role defaults or a role
change, must call `accessLost` in its transaction, and any future path that
changes an effective permission must call `permissionChanged`.

Location uses `memberProfilesChanged` and `permissionChanged` to keep its
sharing periods in step with who sees whom
([location spec](../../location/spec.md#who-sees-whom)).

Later hooks of this kind are added to this decision.

## Reasons

- The triggers differ: a zone changes for one member or for the whole family;
  a profile changes for one member, or a member joins. One hook for both
  would call every module on every change.
- A module may care for one and not the other: tasks re-times by zone and
  reads no birthday.
- Re-syncing from current state stays right whatever order changes arrive
  in, and a hook called once too often does no harm.
- The change's transaction keeps a module's rows and the member's row in
  step: neither commits without the other.

## Alternatives rejected

- **One `memberChanged` hook for every change:** every module would be called
  for every change it ignores, and couldn't tell zone changes from others
  without a diff.
- **Pass what changed (a diff):** each module would apply it to rows that may
  already be out of step; re-syncing from current state can't drift.
- **Modules subscribe to domain events after the commit:** a module's rows
  could miss a change that committed, with nothing to roll back.
