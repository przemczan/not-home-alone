# 0004: Parents manage rewards and hand over a Child's

Parents make the family's rewards. Any member buys one with points; a
Child's purchase waits until a Parent marks it given or turns it down.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

Points buy rewards the family defines
([product 0009](../../product/decisions/0009-tasks-scope.md)). In familyhub.pl a
redemption is "Pending" until a parent approves it, or rejects it and the
points come back ([research](../../product/research/familyhub-tasks.md#main-flows)).
Points are set by Parents ([0003](0003-approval-and-points.md)).

## Decision

- **Parents** create, edit, switch off and delete rewards. A reward has a
  name, a description and a cost in points.
- **Any member** spends points on an active reward they can afford. The
  points are taken at once and recorded in their points history.
- A **Child's** purchase waits until a Parent **marks it given**, or **turns
  it down** and the points come back.
- A **Parent's** purchase is given at once.

Managing rewards and confirming a purchase are role-only actions for the
[role table](../../accounts-and-access/spec.md#roles-and-permissions), asked
in [accounts-and-access](../../accounts-and-access/README.md#open-questions).

## Reasons

- A reward is usually something a Parent hands over, such as an hour of
  games, so the Parent confirms it.
- Taking the points at once stops a Child spending them twice while waiting.

## Alternatives rejected

- **Every purchase final at once:** the Parent who must hand it over may
  never hear of it.
- **Admins manage rewards:** a Parent who isn't admin couldn't run their
  child's rewards.
