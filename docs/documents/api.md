# Documents: data, routes and live events

What the server keeps for [Documents](spec.md), the routes the web and Android
apps call, and the events that keep open screens current. The published
OpenAPI file has the exact shapes once built.

## Tables

Each has `family_id` ([architecture 0010](../architecture/decisions/0010-family-key.md)).
The names are a starting point for the build; what each holds is not.

| Table | Holds |
|---|---|
| `documents` | the owner, title, category, note, who sees it (`private`, `family` or `chosen`), its version number, raised by an edit or a Renew, and when it was added and last changed |
| `document_periods` | one row per date the document has had: the date or none, and, once replaced, who renewed it and when. The row not replaced is the current one |
| `document_files` | each period's files in order: the file, its name, type and size, who added it, and for a photo its thumbnail and display copy with its width and height |
| `document_viewers` | the chosen members |
| `document_reminders` | the document's reminder choices and its picked members |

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
| `GET /:documentId` | One document, with who sees it, who is reminded and its history | view |
| `POST /` | Adds a private document from finished uploads | edit |
| `PUT /:documentId` | Saves the title, category, note, date and files; takes the version it started from | edit |
| `POST /:documentId/renewals` | Renews it: the new date and uploads, and the version it started from | edit |
| `PUT /:documentId/sharing` | Private, the family, or the chosen members | edit, owner |
| `PUT /:documentId/reminders` | The reminder choices and the picked members | edit, owner |
| `DELETE /:documentId` | Deletes it, its history and its files | edit, and the [delete rule](spec.md#who-may-do-what) |
| `GET`, `HEAD /files/:fileId` | A current or earlier file, with Range | view |
| `GET`, `HEAD /files/:fileId/thumbnail`, `/display` | A photo's copies | view |

"Owner" includes a member who [stands in](spec.md#when-a-member-is-removed)
for a removed one. Each document in an answer says what the caller may do with
it, so the apps don't work the rules out again.

| Case | Answer |
|---|---|
| A field, number of files, reminder choice or category that isn't allowed; a Renew date not later than the current one | 422 `validation-failed`, with the reason |
| An upload that isn't the caller's own finished, unclaimed one | 422 `validation-failed`, `file-not-usable` |
| A file that is no photo or PDF the server can read | 422 `validation-failed`, `file-type-not-supported`, naming the file |
| A chosen member without view, or a picked one who can't see the document | 422 `validation-failed`, `member-not-allowed` |
| Making private a document whose owner is removed | 422 `validation-failed`, `no-owner` |
| The document was edited or renewed since the version given | 409, with the version it is now |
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
  them as a chosen member, send the same events after it commits:
  `document-changed` for one that stays, and `document-deleted` for one
  deleted while someone else could still see it.
- `document-hidden` goes only to those who lost sight of it, so the others'
  open screens stay as they are and refetch on `document-changed`.
