# 0006: Each member sets one reminder for the tasks given to them

A due date gets an optional time. Each member chooses in their own settings
when they are reminded of tasks given to them; "anyone" tasks remind nobody.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

Notifications come in the app and by web push, with settings per type and
quiet hours ([product 0011](../../product/decisions/0011-across-modules.md)),
and each module declares its notification types
([modules spec](../../modules/spec.md#the-module-contract)). familyhub.pl
sends "Task "{task}" is due {time}!"
([research](../../product/research/familyhub-tasks.md#notifications)). A task
has a due date ([product 0009](../../product/decisions/0009-tasks-scope.md)).

## Decision

- A task's due date gets an **optional due time**.
- Each member sets **one reminder** in their own tasks notification
  settings, for tasks given to them:
  - a task with only a date: on the due day at a time they choose, by
    default 08:00;
  - a task with a due time: a chosen time before it, by default 1 hour.
- **"Anyone" tasks remind nobody**; they show on Today.
- There are no reminders set per task.
- How a reminder is delivered is asked in
  [live-updates](../../live-updates/README.md#open-questions).

## Reasons

- One setting per member, and no reminder form on each task.
- A time is needed for "1 hour before" to mean anything.
- Reminding everyone of every "anyone" task would be noise.

## Alternatives rejected

- **The creator picks reminder times per task:** a form on every task, and
  the member who gets it can't change it.
- **No reminders now:** a child's chore with a time would rely on Today alone.
