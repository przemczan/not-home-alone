# Notes

The notes module: Markdown notes and checklists, private by default and
shared with the family by their owner.

- [spec.md](spec.md): private and shared notes, folders, editing at the same time, version history, and who may do what.

## Decisions

- [0001-private-by-default.md](decisions/0001-private-by-default.md): a new note is private; its owner shares it with the family and back.
- [0002-own-folders-pins-and-archive.md](decisions/0002-own-folders-pins-and-archive.md): each member files, pins and archives notes for themselves.
- [0003-version-check-on-save.md](decisions/0003-version-check-on-save.md): a save from an older version is refused; checklist items save one by one.
- [0004-version-history.md](decisions/0004-version-history.md): the last 20 versions of each note, restored by whoever may edit it.
- [0005-edit-and-delete.md](decisions/0005-edit-and-delete.md): only the owner shares; filing, pinning and archiving need view.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Notes scope](../product/decisions/0007-notes-scope.md): product ADR on which features are in now, later and never.
- [familyhub.pl's notes](../product/research/familyhub-notes.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [live-updates](../live-updates/README.md).

## Open questions

None yet. How a note made private again, or saved by another member, reaches
open screens is in [live-updates 0005](../live-updates/decisions/0005-notes-hidden-and-saved-events.md).
