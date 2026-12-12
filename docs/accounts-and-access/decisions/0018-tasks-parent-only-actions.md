# 0018: Tasks' Parent-only actions are three rows of the role table

Approval, points and rewards go into the role table as three grouped rows,
Parent and admin yes, Child no. They replace "Approve a finished chore".

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

Actions only some roles may do stay in the role table, not in module
permissions ([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).
Tasks made these actions Parent-only: approving or sending back a Child's
task and setting points ([tasks 0003](../../tasks/decisions/0003-approval-and-points.md)),
managing rewards and handing over a Child's reward
([tasks 0004](../../tasks/decisions/0004-rewards.md)), and undoing an
approval ([tasks 0008](../../tasks/decisions/0008-edit-and-delete.md)). The
role table had only "Approve a finished chore".

## Decision

Three rows in the [role table](../spec.md#roles-and-permissions):

- Approve or send back a Child's task; undo an approval.
- Set a task's points; add or take away points by hand.
- Manage rewards; mark a Child's reward given or turn it down.

## Reasons

- Grouped by what a Parent does, the table stays short enough to scan.
- Every Parent-only action that tasks 0003, 0004 and 0008 decided is named.

## Alternatives rejected

- **One row per action (seven rows):** the tasks rows would outnumber the
  rest of the table.
- **One row, "Tasks: approval, points and rewards":** hides which actions
  it covers.
