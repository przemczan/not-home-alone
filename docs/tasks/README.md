# Tasks

The tasks module: things to do, given to members of the family.

- [spec.md](spec.md): what a task holds, who sees and gets it, recurring tasks, approval, reminders, and who may do what. Points and rewards are the [rewards](../rewards/README.md) module's.

## Decisions

- [0001-checklist.md](decisions/0001-checklist.md): a task may hold a plain checklist, not subtasks.
- [0002-recurring-tasks.md](decisions/0002-recurring-tasks.md): recurring tasks keep a fixed schedule, one open copy at a time.
- [0003-approval-and-points.md](decisions/0003-approval-and-points.md): a Parent approves a Child's task with points, and sets the points.
- [0004-rewards.md](decisions/0004-rewards.md): Parents manage rewards and hand over a Child's.
- [0005-giving-tasks.md](decisions/0005-giving-tasks.md): any member with edit gives a task to anyone who can see tasks.
- [0006-reminders.md](decisions/0006-reminders.md): each member sets one reminder for the tasks given to them.
- [0007-private-tasks.md](decisions/0007-private-tasks.md): tasks are shared unless their owner makes one private.
- [0008-edit-and-delete.md](decisions/0008-edit-and-delete.md): with view, a member does their own task, takes an "anyone" task and comments.
- [0009-tasks-core-as-built.md](decisions/0009-tasks-core-as-built.md): the tasks core as built: fields and limits, views, live events, the given-task notification and the members port.
- [0010-recurring-as-built.md](decisions/0010-recurring-as-built.md): recurring tasks as built: the rules, the next due date in the family time zone, undo and delete of copies, and the timeZones port.
- [0011-approval-and-points-as-built.md](decisions/0011-approval-and-points-as-built.md): approval and points as built: when a task waits, undo, the points history, who sees points, notifications and the Parents call of the members port.
- [0012-reminders-as-built.md](decisions/0012-reminders-as-built.md): task reminders as built: the setting, when a reminder is due, who is reminded, keeping them in step, and time zone changes.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Tasks scope](../product/decisions/0009-tasks-scope.md): product ADR on which features are in now, later and never.
- [familyhub.pl's tasks](../product/research/familyhub-tasks.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [calendar](../calendar/README.md), [live-updates](../live-updates/README.md).

## Open questions

None yet. How reminders are delivered is in
[notifications 0002](../notifications/decisions/0002-reminder-scheduling.md); the Parent-only
actions and a Child's default on tasks in accounts
[0018](../accounts-and-access/decisions/0018-tasks-parent-only-actions.md) and
[0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md).
