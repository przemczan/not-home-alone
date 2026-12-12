# 0003: A Parent approves a Child's task with points, and sets the points

A Child's finished task with points waits for a Parent's approval. Only a
Parent sets a task's points or changes a member's points total, and every
change is kept.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

A Parent approves a finished chore, and points buy rewards
([product 0009](../../product/decisions/0009-tasks-scope.md)). In familyhub.pl
a parent's own finished task gets its points at once, a child's waits for
"Approve", and only parents and admins manage points
([research](../../product/research/familyhub-tasks.md#main-flows)). Roles are
fixed, Parent and Child
([accounts 0009](../../accounts-and-access/decisions/0009-roles.md)). A module
has no permissions of its own, so role-only actions go in the role table
([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).

## Decision

This narrows product 0009's approval to the tasks where points are at stake.

**Approval**

- A **Child's** finished task **with points** waits for approval. Any Parent
  approves it, and the points are added, or sends it back with a reason, and
  it is open again.
- A **Parent's** finished task, or **any task without points**, is done at
  once; points, if any, are added then.
- Undoing a done or approved task is in [0008](0008-edit-and-delete.md).

**Points**

- Only a **Parent** sets or changes a task's points, from 0 to 100. A task a
  Child makes has 0.
- A Parent may **add or take away** points from a member's total by hand,
  with a reason.
- Every change to a member's points is kept in their **points history**:
  approvals, undone approvals, changes by hand and rewards bought
  ([0004](0004-rewards.md)).

These are role-only actions for the
[role table](../../accounts-and-access/spec.md#roles-and-permissions), asked
in [accounts-and-access](../../accounts-and-access/README.md#open-questions).

> Checked against product 0009, accounts 0011 and 0012, modules 0011 and
> shopping list 0001. Write each ADR as a departure from or narrowing of
> those, and link them. Q4–Q6 add role-only actions (approve, set points,
> adjust totals, manage rewards, confirm a purchase). Per modules 0010, list
> them in the accounts role table: add them to accounts-and-access as tagged
> questions for the accounts leftovers Grilling. (the answerer)

## Reasons

- Approval only guards points, so it matters only where points are given to
  a Child.
- A Child can't award themselves points, and the history makes every change
  traceable.
- Fixed roles avoid a per-member switch, which modules 0010 steers away from.

## Alternatives rejected

- **Every finished task with points, a Parent's too, approved by another
  Parent:** a single-parent family could never get a Parent's points.
- **A per-member "needs approval" switch:** a finer permission, which modules
  0010 rejected.
- **Anyone with edit sets points:** a Child could give themselves 100 points.
- **Only admins set points:** a Parent who isn't admin couldn't run their
  child's chores.
