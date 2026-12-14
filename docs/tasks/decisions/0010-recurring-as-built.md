# 0010: Recurring tasks as built

Recurring tasks are built on the tasks core ([0009](0009-tasks-core-as-built.md)):
a task repeats by a rule, one copy of it is open at a time, and marking that
copy done makes the next. This records the choices
[0002](0002-recurring-tasks.md) and the [spec](../spec.md#recurring-tasks)
left open.

- **Status:** agreed, 2026-12-13, in [Tasks: recurring tasks](/tasks/22b84fa5-7f45-4279-af44-20dee556eb3e).

## Context

[0002](0002-recurring-tasks.md) settles the shape: a fixed schedule, one open
copy at a time, the next copy made on marking done, undo taking it back while
nobody changed it, and delete asking "this one only" or "the whole series". It
leaves the exact rules, whose "today" counts, what "changed" means, what an
undo does with a changed copy, and how editing and deleting touch the series.

## Decision

**Copies and series.** Each copy is its own task, tied to a series by
`seriesId`. The series holds the rule, its anchor date (the first copy's due
date), how it ends and how many copies were made. A done copy remembers the
copy its marking done made (`next_copy_id`), so undo knows which one to take
back.

**Rules.**

- Every N days; every N weeks on chosen weekdays; every N months on a day of
  the month; every N years on the anchor's day. N is 1–99.
- Weeks start on Monday, and a weekly rule names at least one weekday. The
  first copy need not fall on a chosen weekday.
- A day of the month past the month's end falls on its last day; 29 February
  falls on 28 February in other years.

**Ends.** Never, on a date (the last day a copy may be due), or after N times
(1–999, the first copy counted). No copy is made past the end.

**Validation.** A repeating task needs a due date, and a copy in a series
can't have its due date cleared. A weekly rule with no weekdays and an end
date before the due date are refused. All answer 400.

**Next due date.** The first schedule date strictly after the later of the
done copy's due date and today. "Today" is read in the **family** time zone,
as a series belongs to the family, through the new `timeZones.family` port
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)).

**One open copy.** Marking a copy done makes the next one in the same
transaction, only when the series has no other open copy and isn't over. The
copy keeps the title, description, category, priority, assignee or "anyone",
due time, points, privacy and owner; its checklist steps are unticked. An
assignee who can no longer be given tasks becomes "anyone". The copy sends no
"a task was given to you" and publishes the core's `task-created` event; there
are no new live events.

**"Changed".** Any write to the copy's row (edit, give, share, a checklist
tick, marking done), checked as `updatedAt` equal to `createdAt`. Comments,
added later, don't count.

**Undo.** Undoing done removes the next copy when it is unchanged, through
the core's delete path, and takes one off the series' count. A changed copy is
kept, and the answer says so (`nextTask: "kept"`), so two copies may be open;
marking the undone copy done again then makes no third copy. The removal is
one function, which sending a task back will reuse
([0003](0003-approval-and-points.md)).

**Delete.** `DELETE /api/v1/tasks/:taskId?scope=this|series`, `this` by
default, under the core's rule: edit, and the owner, a Parent or an admin.

- **This one only:** deletes the copy. When it was the series' open copy, the
  next copy is made as if this one had been skipped, so the chore carries on.
- **The whole series:** deletes the named copy, every open copy and the rule.
  Other done copies stay in Completed, no longer in a series.

**Editing the repeat.** Anyone who may edit the task may change its repeat. A
new rule applies from the next copy, anchored at this copy's due date, and
counts this copy as the first. The same rule again changes nothing. "Doesn't
repeat" ends the series, leaving this copy as a plain task.

**Private series.** A private task's series is its owner's: only they see and
change its copies. Removing a member deletes their private series with their
private tasks; `deleteData` deletes every series after the tasks.

**Reminders.** Each copy is its own item, so the reminders part writes a
copy's reminder when `makeNextCopy` makes it. Tasks declares no
`nextReminders` (CTO, 2026-12-13).

## Reasons

- One row per copy keeps every view, permission, event and notification the
  core built working unchanged for copies.
- The family's time zone gives every member the same next due date, whoever
  marks the copy done.
- Comparing `updatedAt` with `createdAt` needs no extra column and catches
  every write the core makes to a task.
- Keeping a changed copy on undo never throws away someone's work; the toast
  tells the user.
- Making the next copy when the open one is deleted alone matches what "skip
  this one" means for a chore.

## Alternatives rejected

- **Generating copies ahead of time:** a late chore would leave a pile of
  overdue copies, which [0002](0002-recurring-tasks.md) rules out.
- **"Today" in the marking member's time zone:** two members could get
  different next dates for the same chore.
- **Deleting a changed next copy on undo:** loses edits, ticks or giving.
- **A `nextReminders` declaration for series:** a copy is a plain item with
  its own reminder, so the reminders part needs no series-specific hook.
