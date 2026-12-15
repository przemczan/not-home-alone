# Rewards

The rewards module: points members earn by doing tasks, and rewards they
spend them on. It requires the tasks module.

- [spec.md](spec.md): points, the points history, rewards and purchases, what changes while Rewards is off, and who may do what.

## Decisions

Rewards was split out of tasks; the decisions it was built on are still in
tasks' and modules' folders:

- [tasks 0003](../tasks/decisions/0003-approval-and-points.md): a Parent approves a Child's task with points, and sets the points.
- [tasks 0004](../tasks/decisions/0004-rewards.md): Parents manage rewards and hand over a Child's.
- [tasks 0011](../tasks/decisions/0011-approval-and-points-as-built.md): approval and points as built, with the points history.
- [modules 0016](../modules/decisions/0016-required-modules.md): a module may require another; Rewards requires Tasks.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [tasks](../tasks/README.md), [modules](../modules/README.md),
  [notifications](../notifications/README.md), [live-updates](../live-updates/README.md).

## Open questions

None yet.
