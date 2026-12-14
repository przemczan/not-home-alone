# 0013: Files in messages as built

How files in chat messages were built: the table, claiming uploads, the files
route and its problems, deletions and the snapshot hold, the module's storage
seam, and the seam for image copies.

- **Status:** agreed, 2026-12-14, in [Chat: files in messages](/tasks/7c8eaac9-d7f1-4a67-9fdf-3772d7add4d5).

## Context

[0002](0002-any-file-type.md) decided that any type may be shared and that what
the server didn't process is a download, and [0003](0003-file-size-and-free-space-reserve.md)
the limits. [0010](0010-conversations-and-messages-as-built.md) built the
messages. The [spec](../spec.md) gives the rules;
[architecture 0008](../../architecture/decisions/0008-file-storage.md) and
[0017](../../architecture/decisions/0017-write-once-storage-port.md) give the
storage port, and [modules 0013](../../modules/decisions/0013-module-contract-as-built.md)
the contract.

## Decision

**Data model**, migration `0044_chat_files.sql`, table `chat_message_files`
(`adapters/sqlite/schema.ts`): `file_id` (the key, a foreign key to `files`),
`family_id`, `message_id` (foreign key), `position` (0 to 9, checked), `name`,
`media_type` and `size` (copied from the stored file) and `created_at`.

- A unique index on `(message_id, position)` keeps the order; an index on
  `(family_id, message_id)` serves a page of messages.
- A message's text may be empty when it has files. `message-content.ts` holds
  the rule: text trimmed to 0 to 4,000 characters, 0 to 10 distinct file ids,
  at least one of the two. The one text check, `deleted_at IS NOT NULL` implies
  `text = ''`, stays, so no table was rebuilt.
- An edit changes the text only, and may clear it only on a message with files.
- A `ChatMessage` has `files`, in order and empty on a deleted message, each
  `{ id, name, mediaType, size, kind, url }`. `kind` comes from `fileKindOf`:
  `video/*` is video, `audio/*` audio, anything else `file`. `image` is in the
  contract and is sent once a file has copies ([0014](0014-images-and-video-as-built.md)). `url` is
  `/api/v1/chat/files/<id>`. A page's files load in one `IN` query.

**The claim.** `PostMessage` takes `{ text?, fileIds? }` and, in one
transaction, checks the content rule, inserts the message, claims the uploads
with `ModulePlatform.uploads.claim`, inserts the file rows in the order given
and updates `last_message_at`. The claim deletes the `uploads` rows in that
transaction, so a file is attached once, and a rollback releases it. Only the
member's own finished, unexpired upload in the family can be claimed, so
another member's, another family's and an avatar (which has no upload row) are
refused. `chat.message-posted` goes after the commit.

**Routes and problems.**

| Route | Does |
|---|---|
| `POST /conversations/:id/messages` | Takes up to 10 `fileIds` (`MESSAGE_FILES_MAX`). |
| `GET`, `HEAD /api/v1/chat/files/:fileId` | Sends the file; module chat, access view. |

| Case | Answer |
|---|---|
| No text and no files; more than 10; a repeated id | 422 `validation-failed`, reason `message-empty`, `too-many-files` or `duplicate-file` |
| An id that isn't the caller's finished, unexpired, unclaimed upload | 422 `validation-failed`, reason `file-not-usable`; nothing posted |
| File over the size limit, at upload | 413 `upload-too-large`, with `Tus-Max-Size` |
| Free space under the reserve, at upload | 507 `storage-nearly-full` |

- `ReadChatFile` finds the file's row in the family, then its message and
  conversation, and sends it through the port with
  `sendStoredFile(..., { disposition: "attachment" })`. It answers 404 when the
  caller can't see the conversation, a Parent or an admin too, when the message
  is deleted and when the file is unknown.
- Every file is an attachment, whatever its type, so a browser never renders a
  member's SVG or HTML on this site ([0002](0002-any-file-type.md)); `nosniff`
  is on every answer. Range, `ETag` and `HEAD` come from `sendStoredFile`.
- Unsent uploads are deleted with their file when they expire after 24 hours,
  or when the member is removed ([architecture spec](../../architecture/spec.md#storage-port)).

**Deletions.** Each removes the rows in its own transaction, records the files
with `recordDeletions`, and calls `unlinkPending()` after the commit.

- Deleting a message: its files.
- Deleting a conversation, or the last member leaving a private room: every
  message's files.
- `memberRemoved` returns, in `filesToRemove`, only the files of rooms it deletes
  for being left empty; the removed member's other messages keep theirs.
- `deleteData` returns every chat file.
- While a snapshot holds the port, the file stays on disk until the last hold
  is released ([architecture 0017](../../architecture/decisions/0017-write-once-storage-port.md)).

**The storage seam.** Chat's definition has `files: ModuleFiles`. `owns` is true
for a file in `chat_message_files`, so the generic `/api/v1/files/:fileId`
answers 404 for it. `storageUse` sums `size` and counts files per message
author, removed members included; Settings › Files lists it for admins at
`GET /api/v1/settings/files/storage-use`, with every module that declares
files, on or off.

**Seam for image copies.** `application/prepare-files.ts` implements a
`FilePreparer` port: for now it claims the uploads and attaches the originals.
"Chat: images and video" makes the copies there. One repository method,
`fileIdsOfMessages`, collects a message's files for every deletion, and one sum
gives the storage use, so the copies join both in one place.

**Notifications and quotes.** A files-only message's notification and push use
`chat:notifications.newFiles`, "{{author}} sent a file" or "sent {{count}} files",
with plurals, in place of the text. A reply's quote carries `fileCount` and
`firstFileName`, and shows the first file's name or "{{count}} files" when the
text is empty. A message with no text has no mentions.

## Consequences

- A file picked but not sent leaves the disk within 24 hours.
- Files can't be added to or removed from a posted message; delete it.
- Images, HEIC and video got their copies in [0014](0014-images-and-video-as-built.md);
  until a file has copies, it downloads like any file.

**Departures from the Plan:**

- `newFiles` is used only when the files-only message is the recipient's one
  unread message of the conversation; with more unread, the notification keeps
  saying "N new messages", so the count isn't lost. Its placeholder is
  `{{author}}`, like chat's other notification strings.
- A notification type's body key was fixed, so `NotificationRequest` and
  `DeliveredNotification` gained an optional `bodyKey`, read by the notification
  store and web push.
- `UploadQueue` gained translatable labels, Retry on a failed file, Remove on a
  finished one, and an inline layout for the composer.
- The server doesn't say which file of a post was `file-not-usable`, so the
  composer keeps the text, takes every file off, and asks for them again.
- The domain keeps its own `FileKind` type, as the domain doesn't import the
  contracts.

## Alternatives rejected

- **Serving files through the generic route:** it lets any family member read
  any file, so a private room's files would leak.
- **Inline display of SVG, HTML or anything unprocessed:** a member's file
  would run as a page of this site.
- **Letting an edit change files:** it needs a second claim and removal path
  for little use; deleting and posting again does it.
- **A bypass for Parents and admins:** they don't read private rooms
  ([0001](0001-direct-messages-and-private-rooms.md)), so neither do their
  downloads.
