# 0009: The tasks core as built

The tasks core is built: shared and private tasks, giving, checklists, the My
tasks, All and Completed views, marking done and undoing it without approval,
and the "a task was given to you" notification. This records the choices the
spec left open.

- **Status:** agreed, 2026-12-13, in [Tasks: shared and private tasks, giving, checklists, views and permissions](/tasks/e6165091-4207-4bc0-b4e9-9b5cd70aa6d4).

## Context

The [spec](../spec.md) says what a task holds, who sees and gets it, and who
may do what ([0005](0005-giving-tasks.md), [0007](0007-private-tasks.md),
[0008](0008-edit-and-delete.md), accounts
[0017](../../accounts-and-access/decisions/0017-role-defaults-per-module.md) and
[0018](../../accounts-and-access/decisions/0018-tasks-parent-only-actions.md)).
It leaves the categories, the limits, the order of the views and the live
events to the build. Tasks is also the first module with private items, a
notification type of its own and permission rules in its own handlers, so the
later parts of tasks build on what it sets.

## Decision

**Fields.**

- **Category:** a fixed list: homework, cleaning, cooking, outdoor, pet-care,
  self-care, shopping, other. `other` when not chosen.
- **Priority:** low, medium or high. `medium` when not chosen.
- **Due date and time:** both optional; a due time needs a due date, and
  clearing the date clears the time. Both are wall-clock in the family's time
  zone, as calendar events are
  ([calendar 0004](../../calendar/decisions/0004-time-zones.md)).
- **Limits:** a title of 1–120 characters, a description of at most 2000, at
  most 50 checklist steps of 1–200 characters each.
- **Points:** stored, 0 to 100 checked by the database, but always 0. The API
  can't set them until approval and points are built
  ([0003](0003-approval-and-points.md)).
- **Status:** `open` or `done`, a text so a state waiting for approval can be
  added later.

**Private tasks.** A private task's assignee is always its owner and can't be
changed; giving it to anyone else, "anyone" included, is refused with 422
`assignee-not-allowed`. Every route answers 404 for another member's private
task, Parents and admins included, as for a task that doesn't exist.

**Giving.** A task may be given only to a member who is still in the family
and has view or edit on tasks; anyone else is 422 `assignee-not-allowed`. The
`GET /api/v1/tasks/assignees` route lists the members who qualify.

**Views.**

- **My tasks:** open tasks given to me; "anyone" tasks aren't in it.
- **All:** every open task I can see.
- **Completed:** the done tasks I can see, newest done first, 30 a page with a
  cursor.
- Open lists are ordered by due date (none last), then priority (high first),
  then when they were made.

**Permissions in the handlers.** The route gate checks the route's view or
edit; the module checks the finer rules of the spec's table. A refused rule
answers 403 `forbidden`.

- **Mark done:** a task given to me or to anyone needs view; a task given to
  another member needs edit. It works whatever the checklist's steps.
- **Undo done:** the member who marked it done, or a Parent. Undoing an open
  task changes nothing and answers the task as it is, so a second tap isn't an
  error.
- **Tick a step:** view on a task given to me; any other task, "anyone" tasks
  included, needs edit.
- **Make, edit, give and share:** edit; only the owner shares their private
  task.
- **Delete:** edit, and only the owner, a Parent or an admin.

**Live events.** Ids only: `tasks.task-created`, `task-changed`, `task-done`,
`task-undone`, `task-deleted` and `task-shown`. A private task's events go to
its owner only; a shared task's to everyone with view. Sharing sends
`task-shown` to everyone with view. There is no item-hidden event, as a shared
task never turns private again ([0007](0007-private-tasks.md)), and a deleted
task sends `task-deleted`. A repeated done, tick or share changes nothing and
sends nothing.

**Notification.** `tasks.task-given` goes to the member a task is given to, on
making it or giving it, unless they gave it to themselves; an "anyone" task
notifies nobody. Its `itemVisibleTo` reads the task: it must exist and be
shared or the member's own. Giving the task to someone else withdraws it from
the previous assignee, and deleting the task withdraws it from everyone.

**A removed member.** Their private tasks and steps are deleted. Their open
shared tasks stay given to them and show them as removed
([modules 0012](../../modules/decisions/0012-removed-member-handler.md)); any
member with edit can give them to someone else.

**The members port.** The giving rules need other members' roles and
permissions, which no module could read. `ModulePlatform.members` gives them
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)).

## Reasons

- A fixed category list keeps the cards and filters translatable without a
  settings screen; a family's own categories can come later.
- Points stored now spare the approval part a migration, and refusing them in
  the API keeps the Parent-only rule until it is built.
- Answering 404 for another's private task tells nobody it exists.
- Keeping marking done, undoing and deleting each in one application service
  gives recurring copies, approval and reminders one place to hook in.

## Alternatives rejected

- **Free-text categories:** untranslatable, and duplicates by spelling.
- **"Anyone" tasks in My tasks:** they would crowd every member's own list;
  they show under All and, later, on the Today screen.
- **403 for another's private task:** tells the caller it exists.
- **An item-hidden event:** nothing turns a shared task private.
