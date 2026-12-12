# 0005: Any member with edit gives a task to anyone who can see tasks

Giving a task needs only edit on tasks, with no role rule. It goes to a member
with view or edit on tasks, or to "anyone".

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

A task has one assignee or "anyone"
([product 0009](../../product/decisions/0009-tasks-scope.md)). familyhub.pl has
a "Can assign tasks" right
([research](../../product/research/familyhub-tasks.md#sharing-and-who-sees-what)),
but a module here has only edit, view and none
([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).

## Decision

- Any member with **edit** on tasks may give a shared task to:
  - any member with **view or edit** on tasks, themselves included; or
  - **"anyone"**.
- A member with **none** on tasks can't see a task, so can't be given one.
- A private task is never given to anyone else
  ([0007](0007-private-tasks.md)).

## Reasons

- Keeps to edit, view and none, with no role rule to add.
- Only Parents set points ([0003](0003-approval-and-points.md)), so a Child
  giving a sibling a task can't award anything.

## Alternatives rejected

- **Parents give tasks to anyone; a Child only to themselves or "anyone":** a
  role rule modules 0010 keeps out of modules, and an older sibling couldn't
  hand on a task.
- **Only Parents give tasks to others:** the same, and stricter.
