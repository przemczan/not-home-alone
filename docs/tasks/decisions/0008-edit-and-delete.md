# 0008: Tasks' departures from the default edit and delete

With view, a member may do their own task, take an "anyone" task, and
comment. Editing, giving and deleting keep the default.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

By default every change to a shared item needs edit, and deleting it is for
its owner, a Parent or an admin; a module states where it departs from this
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md),
[accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
A Child's finished task with points waits for a Parent's approval
([0003](0003-approval-and-points.md)).

## Decision

**Departures, with view**

- **The member a task is given to** may mark it done, undo that, and tick its
  checklist ([0001](0001-checklist.md)).
- **An "anyone" task** may be marked done by any member with view; whoever
  marks it done gets its points.
- **Commenting** on a shared task. A comment is deleted by its author, a
  Parent or an admin.

**Undoing done**

- Before approval: the member who marked it done, or a Parent.
- After approval: only a Parent; the points are taken back
  ([0003](0003-approval-and-points.md)).
- On a recurring task, undoing removes the next copy if nobody has changed it
  ([0002](0002-recurring-tasks.md)).

**Default kept**

- Making and editing a task, giving it
  ([0005](0005-giving-tasks.md)), marking done a task given to another
  member, and ticking the checklist of a task not given to oneself need edit.
- Deleting a task is for its owner, a Parent or an admin.
- Setting points, approving, and rewards are for Parents
  ([0003](0003-approval-and-points.md), [0004](0004-rewards.md)).

> Option 1 with one change. The member a task is given to may mark it done,
> undo that, and tick its checklist with view only. An "anyone" task can also
> be marked done by any member with view, not only edit, and whoever marks it
> done gets its points. A Child's task with points still waits for a Parent's
> approval, so view is enough. Before approval, the member who marked it done
> (or a Parent) may undo it. After approval, only a Parent undoes it, and the
> points are taken back. Editing, giving and deleting keep the default.
> (the answerer)

> Otherwise a Child with view would see an "anyone" chore with points and not
> be able to take it, which is a strange screen. Approval already guards the
> points, so edit adds nothing here. (the answerer)

## Reasons

- A Parent may give a Child view only: the Child does their chores, and
  takes "anyone" chores, without changing or making others' tasks.
- Approval already guards the points, so edit adds nothing to marking done.
- The member a task is given to must be able to ask about it.

## Alternatives rejected

- **Marking done needs edit, as everything else:** a Child with view can't do
  their own chores.
- **"Anyone" tasks need edit to mark done:** a Child with view sees a chore
  they can't take.
- **Anyone with view marks any task done:** a member could finish another
  member's task.
- **Commenting needs edit:** the member a task is given to can't ask about it.
