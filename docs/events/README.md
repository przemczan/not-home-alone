# Events

The Calendar module: the family's events, what happens when. The domain keeps
its old name, events, until it is renamed.

- [spec.md](spec.md): what is known about events.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Calendar module name](../product/decisions/0005-calendar-module-name.md) and [Calendar scope](../product/decisions/0010-calendar-scope.md): product ADRs; the module is "Calendar", and which features are in now, later and never.
- [familyhub.pl's calendar](../product/research/familyhub-calendar.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [tasks](../tasks/README.md), [live-updates](../live-updates/README.md).

## Open questions

- Rename this domain to `calendar/` and its links, as [0005](../product/decisions/0005-calendar-module-name.md) names the module. (Task)
- Where does a birthday come from: an event made by hand, or a member's profile? (Grilling)
- Does the iCal feed hold every event the member may see, and how is its secret link renewed? (Grilling)
- How are time zones handled for members who travel? (Grilling)
- Which reminder times are offered, and who sets them: the event's creator or each member? (Grilling)
- Where does the calendar depart from the default meaning of edit and delete ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), such as who may change an event they were invited to, and can an event be shared with chosen members? (Grilling)
