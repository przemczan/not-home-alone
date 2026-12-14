# 0025: A member may set their own time zone; without one it is the family's

A member picks their time zone in their profile. Until they do, they have the
family's, which is never copied into their account.

- **Status:** agreed, 2026-12-13, in [Notification settings and quiet hours](/tasks/337c3635-4c8e-46e7-82e4-86912e875e3f).

## Context

The [notifications spec](../../notifications/spec.md#settings-and-quiet-hours),
[notifications 0002](../../notifications/decisions/0002-reminder-scheduling.md)
and the [tasks spec](../../tasks/spec.md#reminders) already say a member has
their own time zone, for quiet hours and for task reminders. Accounts had no
such field; only the family has one ([0021](0021-family-time-zone.md)).
Calendar screens show the device's zone
([calendar 0004](../../calendar/decisions/0004-time-zones.md)).

## Decision

- **The field:** an optional time zone on the member. Empty means "the
  family's".
- **Never copied:** the family's zone is not stored in the member's row. A
  later change to the family time zone reaches every member who never picked
  one at once; a member who picked one keeps it.
- **One helper,** `memberTimeZone(member, familyTimeZone)` in the accounts
  module, answers the member's zone or else the family's. Quiet hours use it,
  and task reminders will.
- **Who sets it:** the member, on their own profile only, like language, with
  `PATCH /api/v1/account/profile`. Only a zone the server knows is accepted
  (the IANA names, and UTC); any other answers 400. The change is in the
  [audit log](0015-audit-log.md) as a profile change.
- **In the profile,** the first choice is "Family's (zone)", which clears it,
  then the zones. When the device's zone differs from the member's own, the
  profile suggests "Use this device's zone".
- **Calendar** is unchanged: screens still show the device's zone.

## Update

2026-12-13, in [Tasks: reminders](/tasks/3a2b4943-282a-4a6c-84cb-0231c9606c0d):
task reminders stored in a member's zone are re-timed when it changes.
`memberTimeZonesChanged` re-times these members' future reminders and is
called when the member's own zone or the family zone changes: for that member
when they change their own, and for every member when the family's changes,
as a timed task's due moment is read in the family zone even for a member
with their own
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md),
[tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)).
Both calls run in the change's transaction.

2026-12-14, in [Calendar: default, per-event and birthday reminders](/tasks/08259232-d2d4-43c5-99aa-61b4b8e7e3f2):
a change of a member's time zone re-times the reminders worked out from it,
calendar's as well as tasks', through `memberTimeZonesChanged`
([calendar 0011](../../calendar/decisions/0011-reminders-as-built.md),
[tasks 0012](../../tasks/decisions/0012-reminders-as-built.md),
[modules 0014](../../modules/decisions/0014-member-change-hooks.md)).

## Reasons

- A member who travels or lives in another zone gets quiet hours and reminders
  at their own hours.
- Not copying the family's zone means nobody keeps a stale zone after the
  family's changes.

## Alternatives rejected

- **Copy the family's zone into each member at joining:** a later change of the
  family's zone reaches nobody.
- **Take the device's zone automatically:** the server would follow every
  phone's setting, and a wrong device clock would move quiet hours.
- **Only the family's zone:** quiet hours at the wrong hour for a member in
  another zone.
