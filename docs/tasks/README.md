# Tasks

The tasks module: things to do, given to members of the family.

- [spec.md](spec.md): what is known about tasks.

## Decisions

None yet.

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

- Can a task hold a checklist or subtasks? Its other fields are [decided](../product/decisions/0009-tasks-scope.md). (Grilling)
- How do recurring tasks repeat: which rules, and is the next one made on a date or when the last one is done? (Grilling)
- Whose finished tasks need a parent's approval, who sets the points, and who manages rewards? Points and rewards are [decided](../product/decisions/0009-tasks-scope.md). (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- Who may give a task to whom: anyone, or only some roles? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- Does a member get a reminder before a task is due? (Grilling)
- Where do tasks depart from the default meaning of edit and delete ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), such as whether the member a task is given to may mark it done with view only, and can a task be shared with chosen members? (Grilling)
