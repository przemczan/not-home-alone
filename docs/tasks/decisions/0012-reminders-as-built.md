# 0012: Task reminders as built

Tasks remind the member a task is given to, once, at a time that member
chose. This records the setting, how the moment is worked out, who is
reminded, how the reminders are kept in step with the tasks, and the two
additions to the module contract it needed.

- **Status:** agreed, 2026-12-13, in [Tasks: reminders](/tasks/3a2b4943-282a-4a6c-84cb-0231c9606c0d).

## Context

[0006](0006-reminders.md) settles the shape: each member sets one reminder for
the tasks given to them, "anyone" tasks remind nobody, and nothing is set per
task. The reminders table and the one timer are built
([notifications 0006](../../notifications/decisions/0006-reminders-as-built.md)),
the family time zone port is built
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)),
and a member may have their own time zone
([accounts 0025](../../accounts-and-access/decisions/0025-member-time-zone.md)).
Left open: the exact setting, which time zone reads which time, who counts as
reminded, which writes touch a reminder, and how a change of time zone
reaches reminders already stored.

## Decision

**The setting.** Each member has one task reminder setting:

- for a task with only a date, a **time on the due day**, by default 08:00;
- for a task with a due time, **minutes before it**, one of 0, 5, 10, 15, 30,
  60, 120, 180 or 1440, by default 60.

There is no "off" in it: the member turns the `tasks.task-reminder` type off
with its in-app and push switches in Account › Notifications.

**Storage.** `task_reminder_settings`: `family_id`, `member_id`, `day_minute`
(0–1439), `minutes_before` and `changed_at`, with the primary key
`(family_id, member_id)`. No row means the defaults, and saving the defaults
deletes the row. The routes are `GET` and `PUT /api/v1/tasks/reminder-setting`,
needing view on Tasks. They are the caller's own setting and are not audited.

**When a reminder is due.**

- **A task with only a date:** the chosen time on the due day, in the
  **member's** time zone: their own, else the family's.
- **A task with a due time:** the due moment is the due date and time read in
  the **family** time zone, as in the core
  ([calendar 0004](../../calendar/decisions/0004-time-zones.md)). The reminder
  is that many real minutes before it, computed in UTC, so "1 hour before"
  stays 60 minutes across a daylight saving change.
- **A wall-clock time that doesn't exist** (the clocks spring forward) moves
  forward by the length of the gap. **A repeated one** (the clocks fall back)
  takes the earlier moment.
- The moment is stored in UTC.

**Who is reminded.** Only the assignee of an open task with a due date. These
store nothing: "anyone" tasks, done tasks, tasks waiting for approval, and a
moment already past. An overdue task gets no repeat reminder. A removed
member has none stored. A private task reminds its owner, who is its
assignee. A shared task never becomes private
([0007](0007-private-tasks.md)), so there is no "made private" path: sharing
a task goes through saving it and re-syncs its reminder, and
`itemVisibleTo` stays the safety net at delivery.

**Keeping reminders in step.** `syncTask` replaces a task's reminders through
`ModulePlatform.reminders.replaceForItem`, without `memberIds`, so a previous
assignee's reminder is cleared too. It runs in the same transaction as:
create, edit (giving included), share, mark done, undo done, approve, send
back and the recurring next copy. The reminders are removed when a task is
deleted, when a whole series is deleted, and when undoing done removes a
next copy. Saving the setting re-syncs every open dated task given to that
member, in the same transaction.

**No `nextReminders`.** Tasks declares none. Each recurring copy is its own
task, made when the one before is marked done
([0010](0010-recurring-as-built.md)), and its reminder is written when the
copy is made. A copy that doesn't exist yet needs no reminder.

**The notification type,** `tasks.task-reminder`: a title, a body with a date
and a time variant, and a label in the settings. Its params are
`{ taskTitle, context: "date" | "time", time? }` and its link is
`/tasks/<id>`. It uses the core's `itemVisibleTo`.

**Time zone changes.** Stored moments depend on the member's zone, so two
additions to the module contract
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)):

- `ModulePlatform.timeZones.ofMember(tx, memberId)`, next to `family(tx)`:
  the member's own zone, else the family's
  ([accounts 0025](../../accounts-and-access/decisions/0025-member-time-zone.md)).
  It takes the caller's transaction, so it sees a zone saved a moment ago.
- `ModuleDefinition.memberTimeZonesChanged?(ctx)`, with the
  `ModuleDataContext` and `memberIds`. Accounts' `UpdateProfile` calls it in
  its own transaction when a member's zone changes, through an accounts port
  with a platform adapter, as member removal is. The family-settings change of
  the family zone calls it in its transaction for every member, not only
  those with no zone of their own: a timed task's due moment is read in the
  family zone ([calendar 0004](../../calendar/decisions/0004-time-zones.md)),
  so a member with their own zone has timed reminders to move too, while
  their date-only ones come out the same. The hook means "the zone these
  members' reminders are worked out in may have changed" and says nothing
  about which; Tasks re-syncs those members' future reminders with it, which
  is idempotent.

The web surface gets `WebSurface.notificationSettings?: ComponentType`:
Account › Notifications renders it at the top of that module's card. The
platform card hosts the slot and owns none of its rules. The existing
`settings` and `settingsScreen` stay for family-level module settings.

**Departures from the plan.**

- The params use `taskTitle`, not `task`, to match the module's other
  notifications.
- `syncTask` takes no transaction argument, because the tasks application
  layer has none: the adapter writes through the shared connection the
  transaction runs on, as `FamilyCalendar` does.

## Reasons

- One setting per member, with no per-task choice, is what
  [0006](0006-reminders.md) asked for, and the notification switches already
  say "off".
- The family zone reads a due time the same for everyone, as the core
  already does. The member's zone only picks the hour of the day for a
  date-only task.
- Computing "minutes before" in UTC keeps the promised lead time across a
  daylight saving change. Taking the gap's end and the earlier repeat keeps a
  reminder from being lost or sent twice.
- Writing the reminder in the transaction of every task write means a
  rollback leaves no stray reminder and a committed change never leaves a stale
  one.
- A hook for time zone changes lets the owner of the reminders re-time them,
  with no module reading accounts' tables.

## Alternatives rejected

- **A separate "off" in the setting:** a second switch for what the
  notification switches already do.
- **Reading a due time in the member's zone:** two members would be told at
  different moments for the same due time.
- **A `nextReminders` declaration:** see above; a copy is a plain task.
- **Re-timing reminders when they fire:** the timer sends what is stored, and
  a late correction would send at the wrong time once.
