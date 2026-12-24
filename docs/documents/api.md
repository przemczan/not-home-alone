# Documents: data, routes and live events

What the server keeps for [Documents](spec.md), the routes the web and Android
apps call, and the events that keep open screens current. The published
[OpenAPI file](../../packages/contracts/openapi.json) has the exact shapes.

## Tables

Each has `family_id` ([architecture 0010](../architecture/decisions/0010-family-key.md)).

| Table | Holds |
|---|---|
| `documents` | the owner, title, category, note, who sees it (`private`, `family` or `chosen`), its version number, raised by an edit or a Renew, and when it was added and last changed, and by whom |
| `document_periods` | one row per date the document has had, numbered in their order: the date or none, and, once replaced, who renewed it and when. The row not replaced is the current one |
| `document_files` | each period's files in order: the file, its name, type and size, who added it, and for a photo its thumbnail and display copy with its width and height |
| `document_viewers` | the chosen members |
| `document_reminders` | the document's reminder choices, a row each |
| `document_reminded_members` | the members picked to be reminded |

- Renew closes the current period and opens a new one, so files never move
  between rows and history needs no copy.
- The reminders to send are the platform's rows, written with
  `ModulePlatform.reminders`. All of a document's future moments are stored,
  so `nextReminders` isn't needed.

## Routes

Under `/api/v1/documents`, each needing the module on and the permission
shown. A document the caller may not see answers 404, as an unknown one does;
one they see but may not change that way answers 403.

| Route | Does | Needs |
|---|---|---|
| `GET /` | The documents the caller sees, in the [list's order](spec.md#finding-a-document); `query` and `category` narrow it | view |
| `GET /expiring-soon` | What the [Today card](spec.md#today-card) lists, with how many there are in all | view |
| `GET /members` | The members with view or edit on Documents, by display name: whom an owner can choose, and who of the chosen or picked can see it now | view |
| `GET /:documentId` | One document, with who sees it, who is reminded and its history | view |
| `POST /` | Adds a private document from finished uploads | edit |
| `PUT /:documentId` | Saves the title, category, note, date and files; takes the version it started from | edit |
| `POST /:documentId/renewals` | Renews it: the new date and uploads, and the version it started from | edit |
| `PUT /:documentId/sharing` | Private, the family, or the chosen members | edit, owner |
| `PUT /:documentId/reminders` | The reminder choices and the picked members | edit, owner |
| `DELETE /:documentId` | Deletes it, its history and its files | edit, and the [delete rule](spec.md#who-may-do-what) |
| `GET`, `HEAD /files/:fileId` | A current or earlier file, with Range | view |
| `GET`, `HEAD /files/:fileId/thumbnail`, `/display` | A photo's copies | view |

- **An edit and a Renew** send `baseVersion`, the version they started from.
  An edit sends the whole content, with one ordered list of file ids: each a
  file the document has now, or a finished upload of the caller's. One left
  out is deleted for good.
- **`updatedBy`** is who last added, edited or renewed it, so the apps can name
  them when an edit is refused as `document-changed-since`. Changing who sees it
  or its reminders leaves it. It is null for a document last changed before the
  server kept it.
- **Who sees it** is `sharing`, one of `private`, `family` and `chosen`, with
  `chosenMemberIds`. A member who stands in for a removed owner may leave
  themselves out: that answer is the last they see of it.

"Owner" includes a member who [stands in](spec.md#when-a-member-is-removed)
for a removed one. Each document in an answer says what the caller may do with
it, so the apps don't work the rules out again.

| Case | Answer |
|---|---|
| A field of the wrong shape: a title or note too long, an unknown category, sharing or reminder choice, a date that isn't one | 400 `validation-failed`, as on every route |
| No file or more than 10; the same file twice | 422 `validation-failed`, `file-count-not-allowed` or `duplicate-file` |
| A Renew date not later than the current one | 422 `validation-failed`, `renewal-date-not-later` |
| More than 5 reminder choices, or one given twice | 422 `validation-failed`, `reminder-choices-not-allowed` |
| `chosen` with nobody, or members with another choice | 422 `validation-failed`, `members-not-chosen` |
| An upload that isn't the caller's own finished, unclaimed one | 422 `validation-failed`, `file-not-usable` |
| A file that is no photo or PDF the server can read | 422 `validation-failed`, `file-type-not-supported`, then the upload's id |
| A chosen member who is the owner, or has no view and wasn't chosen before; or a picked one who is the owner, or can't see the document and wasn't picked before | 422 `validation-failed`, `member-not-allowed` |
| Making private a document whose owner is removed | 422 `validation-failed`, `no-owner` |
| The document was edited or renewed since the version given | 409 `document-changed-since`, with the version it is now in `reasons` |
| The media slot stayed taken | 503 `busy`, with `Retry-After` |

### Files

- **Taken in as chat does it** ([chat 0013](../chat/decisions/0013-files-as-built.md),
  [0014](../chat/decisions/0014-images-and-video-as-built.md)): uploads over
  tus, checked, prepared outside the transaction, then claimed inside it. A
  save that fails removes what it made.
- **A PDF** is known by its first bytes, `%PDF-`, and is never given to the
  media port. Its type is served as `application/pdf` whatever was declared.
- **Only these routes serve them.** The module's `files.owns` is true for
  every file and copy it keeps, earlier versions' too, so the generic files
  route answers 404. Each request checks who may see the document again.
- **Shown in place:** the type served is one the server found out itself, so
  photos and PDFs may open in the browser and not only download.
- **Settings › Files** counts each file under the member who added it.

## Live events

Each carries `documentId` only
([live-updates](../live-updates/spec.md#who-gets-an-event)).

| Event | Sent when | Goes to |
|---|---|---|
| `documents.document-created` | A document is added | its owner |
| `documents.document-changed` | It is edited or renewed, or its reminders or who sees it change | everyone who could see it before and still can |
| `documents.document-shown` | Someone gains sight of it by a change of who sees it | those members only |
| `documents.document-hidden` | Someone loses sight of it that way | those members only |
| `documents.document-deleted` | It is deleted | everyone who could see it |

- The documents a removal touches, the member's own and those shared with
  them as a chosen member, reminding them as a picked one, or left with no
  owner and nobody picked, send `document-changed` after it commits for each
  one that stays. One it deletes sends nothing, as nobody left could see it.
- `document-hidden` goes only to those who lost sight of it, so the others'
  open screens stay as they are and refetch on `document-changed`.
