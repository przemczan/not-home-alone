# 0011: Approval and points as built

Approval and points are built on the tasks core
([0009](0009-tasks-core-as-built.md)) and recurring tasks
([0010](0010-recurring-as-built.md)): a Child's finished task with points
waits for a Parent, and every change to a member's points is kept. This
records the choices [0003](0003-approval-and-points.md), [0008](0008-edit-and-delete.md)
and the [spec](../spec.md#doing-a-task-approval-and-points) left open.

- **Status:** agreed, 2026-12-13, in [Tasks: approval, points and points history](/tasks/eb65bf98-174e-4acd-95a6-e53245eeb01b).

## Context

[0003](0003-approval-and-points.md) says a Child's finished task with points
waits for a Parent, who approves it or sends it back, and that only a Parent
sets points. [0008](0008-edit-and-delete.md) says who may undo. They leave
the exact rule for waiting, whose points count, what undo does to the points,
who sees them, how sending back works with recurring tasks, which
notifications go out, and the limits.

## Decision

**Status.** A task is `open`, `waiting-for-approval` or `done`.

**When a task waits.** Marking done needs approval when the task has points
above 0, the member who marks it done is a Child, and the member who gets the
points is not a Parent. Otherwise the task is done at once, and when it has
points, they are added in the same transaction. A Parent marking a Child's task
done counts as approving it: the Parent is recorded as the approver and the
points are added. A removed or unknown points member counts as not a Parent.

**Whose points.** The member a task is given to; for an "anyone" task, the
member who marked it done. It is fixed as the task is marked done: giving a
waiting task to someone else leaves its points with that member, as the work
was done by then.

**Waiting, approve, send back.**

- A waiting task keeps who marked it done and when, and who gets the points.
  It has no approver yet.
- **Approve** (Parent only): the task is done, the approver is recorded and
  the points are added to the member. It is a `task-approved` entry in their
  history.
- **Send back** (Parent only, with a reason): the task is open again, done is
  cleared, and the reason, the Parent and the time are kept on the task until
  it is marked done again.
- Approving or sending back a task that isn't waiting answers 409
  `task-state-changed`.

**Undo.**

- Before approval (a waiting task), the member who marked it done or a Parent.
- After points were added, only a Parent. The points are taken back with an
  `approval-undone` entry, in the same transaction.
- A done task with 0 points: the member who marked it done or a Parent.
- Undoing an open task answers 409 `task-state-changed`; it was a quiet no-op
  before.
- Marking done a done or waiting task still changes nothing.

**Sending back a recurring copy.** The copy's next copy was made when it was
marked done. Sending it back removes that next copy when nobody changed it,
with the function undo uses ([0010](0010-recurring-as-built.md)). The next copy
is made when a copy is marked done, waiting included, and never on approval.

**The points lock.** A task's points change only while it is open or waiting.
Changing the points of a done task answers 409 `task-state-changed`. Sending
the value it already has is never an error.

**Setting points.** Only a Parent sets points, 0 to 100. A Child who makes a
task with other points than 0, or edits a task's points to a different value,
gets 403; sending the current value is fine. A private task always has 0
points: asking for more answers 422 `validation-failed`, its owner a Parent
too.

**Points history.** One entry per change: `task-approved`, `approval-undone`
or `by-hand`, with the amount, the member, who did it, the task's title and the
time. A total is the sum of a member's entries, and may go below zero. Rewards
checks "can afford" against that total
([0004](0004-rewards.md)).

- **By hand:** a Parent adds or takes away points from a member who isn't
  removed. The amount is -1000 to 1000, not 0, and the reason 1–200 characters.
- **Pages:** newest first, 30 a page, by an opaque cursor like the Completed
  view's. A bad cursor answers 400.
- **Entries outlive their task.** An entry copies the task's title and points to
  the task by `task_id`, set to null when the task is deleted. Deleting a done
  task keeps the points it gave.
- **Removal:** a removed member's entries are kept; `deleteData` deletes them.

**Who sees points.** Each member sees their own total and history; a Parent
sees everyone's, listed by display name with 0 for no entries. A Child asking
for another member's history gets 403. `tasks.points-changed` goes to the
member and every Parent.

**Notifications.**

- `tasks.task-waiting-for-approval`: to every Parent, with the member's name,
  the task and the points.
- `tasks.task-approved`: to the member who gets the points, unless they
  approved it. A Parent marking a Child's task done sends it too.
- `tasks.task-sent-back`: to the member who gets the points, with the reason.
- Each is visible only while the member may see the task.
- Approving or sending back withdraws nothing. Withdrawing works per item and
  would take the task's other notifications with it. Deleting the task
  withdraws all of them, through the core's delete path.
- A private task has no points, so it never notifies.

**Live events.** `tasks.task-status-changed` on approve and send back, to the
task's audience; `tasks.points-changed` whenever an entry is written. Marking
done and undo keep `task-done` and `task-undone`.

**The members port.** Tasks needs every Parent, so `parents()` is added to the
`members` port: the family's Parents who aren't removed. It takes no
transaction, like the port's other calls
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)).

**Views.** My tasks and All show open and waiting tasks; Completed shows done
tasks only. A Parent's All view has a "Waiting for approval" filter, applied
in the client.

## Reasons

- Waiting only where a Child's points are at stake keeps approval to the case
  [0003](0003-approval-and-points.md) set it for.
- Counting a Parent's marking as approval gives a Parent's task for a Child
  its points at once, with the Parent on record.
- An entry for every change makes the total traceable, and an undone approval
  shows as its own line, not as a vanished one.
- Copying the title lets the history read well after the task is deleted.
- Letting totals go below zero keeps undo and by-hand changes simple; the
  reward check is the one place that cares.
- Withdrawing nothing is safer than withdrawing a task's other notifications
  with it. A notification that is no longer visible is hidden by its
  `itemVisibleTo`.
- The next copy on marking done keeps one rule for recurring tasks, as in
  [0002](0002-recurring-tasks.md).

## Alternatives rejected

- **Making the next copy on approval:** a chore a Child did would not come back
  until a Parent was free.
- **Deleting a task's entries with the task:** a deleted chore would take
  earned points away.
- **Refusing totals below zero:** an undo could then fail for a member who has
  spent the points.
- **Withdrawing the waiting notification on approve:** the port withdraws per
  item, so it would also remove the other notifications of the task.
- **Any member sees every total:** a Child would see what others earned.
- **A transaction on `parents()`:** the other port calls read through accounts
  and take none.
