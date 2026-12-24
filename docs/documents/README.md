# Documents

The Documents module (Polish: **Dokumenty**): the household's papers, such as
warranties, insurance, car inspections and passports, with their files and
the dates they expire.

- [spec.md](spec.md): documents and their files, who sees them, Renew and history, search, reminders, the Today card, who may do what, and what the platform doesn't cover.
- [api.md](api.md): the tables, the routes and the live-update events.

## Design

- [design/documents.html](design/documents.html): the Documents screens for the web app and the Android app, in light and dark: the list, a document, adding and editing, who sees it, reminders, Renew, the Today card, what a Child with view sees, and the empty, expired, loading, error and offline states. It ends with the new shared parts, the spec's choices to confirm and what the design assumed where the spec is silent. One self-contained file that opens offline.

## Decisions

- [0001-private-until-shared.md](decisions/0001-private-until-shared.md): a document is private until its owner shares it with the family or with chosen members.
- [0002-edit-renew-and-delete.md](decisions/0002-edit-renew-and-delete.md): edit changes and renews a shared document; only the owner decides who sees it and who is reminded.
- [0003-fixed-categories.md](decisions/0003-fixed-categories.md): ten fixed categories; a family can't add its own yet.
- [0004-photos-and-pdfs.md](decisions/0004-photos-and-pdfs.md): 1 to 10 photos or PDFs, checked by their content.
- [0005-renew-keeps-history.md](decisions/0005-renew-keeps-history.md): Renew takes a new date and new files, and keeps the old ones as an earlier version.
- [0006-reminders.md](decisions/0006-reminders.md): 1 month and 1 week before, at 08:00 in each reminded member's time zone; losing sight of a document ends its reminders.
- [0007-expires-soon-and-expired.md](decisions/0007-expires-soon-and-expired.md): "expires soon" is the last month before the date; an expired document stays on Today for a month.
- [0008-removed-owner.md](decisions/0008-removed-owner.md): private documents go with their owner; shared ones stay, and members with edit stand in for the owner.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product 0017](../product/decisions/0017-documents-module.md): why Documents was added to the modules.
- [Build plan, part 15](../build-plan.md#15-documents): the build, one sub-part per Task.
- [modules](../modules/README.md), [notifications](../notifications/README.md),
  [architecture](../architecture/README.md), [live-updates](../live-updates/README.md).
- [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3): the Initiative that builds it.

## Open questions

None. What the platform doesn't cover is in
[spec.md › Gaps in the platform](spec.md#gaps-in-the-platform).
