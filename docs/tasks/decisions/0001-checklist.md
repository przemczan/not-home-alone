# 0001: A task may hold a plain checklist, not subtasks

A task may hold a checklist of steps, each just a text and a tick. A step has
no assignee, due date or points of its own.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

A task's fields are decided: title, description, category, priority, one
assignee or "anyone", and a due date
([product 0009](../../product/decisions/0009-tasks-scope.md)). familyhub.pl
has no subtasks ([research](../../product/research/familyhub-tasks.md#not-seen)).
A chore such as "clean your room" is easier for a child in steps.

## Decision

This adds one field to the fields product 0009 lists:

- A task may hold a **checklist**: an ordered list of steps. Each step has a
  text and is ticked or not.
- A step has **no assignee, due date or points** of its own. Points stay on
  the task ([0003](0003-approval-and-points.md)).
- A task can be **marked done whatever its steps**: ticking every step
  doesn't mark it done, and an unticked step doesn't block it.
- Who may tick a step is in [0008](0008-edit-and-delete.md).

## Reasons

- Steps help a child through a chore without a second task model.
- Keeping points and the assignee on the task keeps approval and reminders
  about one thing.

## Alternatives rejected

- **Subtasks that are full tasks** (their own assignee, date and points): a
  tree of tasks to approve, remind and repeat, for little gain at home.
- **Neither for now:** loses the step-by-step help for children.
