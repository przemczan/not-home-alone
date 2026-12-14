# Chat spec

Chat is a module for messages between members: "General", family rooms,
private rooms and direct messages, with files and images. Open questions are
in the [README](README.md#open-questions).

## The module

- One of the five initial modules; it can be switched off for the whole
  instance ([modules](../modules/spec.md)).
- familyhub.pl's chat is the model, with files as well as photos and without
  its PIN encryption ([product 0008](../product/decisions/0008-chat-scope.md)).
- Messages, their edits, deletes, reactions and pins, read positions and
  typing arrive live; a private conversation's events reach only its members
  ([live-updates](../live-updates/spec.md#who-gets-an-event)).

## Conversations

| Kind | Who sees it | Who runs it |
|---|---|---|
| **General** | Every member with view on chat. | Always there; made on first use. |
| **Family room** | Every member with view on chat. | Created and renamed with edit; deleted by its creator, a Parent or an admin. |
| **Private room** | Its members only. | Any member with edit creates it and picks members; any member adds others; each may leave; its creator renames and deletes it while still a member; it is deleted when the last member leaves. |
| **Direct message** | Its two members only. | One per pair. Can't be renamed or joined. |

- **General** is made the first time a member lists the conversations, as
  that is how a client learns its id
  ([0010](decisions/0010-conversations-and-messages-as-built.md)).
- **One direct message per pair:** opening one with a member gives the pair's
  existing one, whoever started it.
- **Deleting a room** deletes all its messages.
- **A member added later** to a private room sees its whole history.
- **Leaving** a private room needs edit; view only reads
  ([0007](decisions/0007-edit-and-delete.md)).
- **Room name:** 1 to 80 characters, trimmed.

- A private room or direct message is never seen by a member outside it,
  Parent or admin, a Child's included
  ([0001](decisions/0001-direct-messages-and-private-rooms.md),
  [accounts 0012](../accounts-and-access/decisions/0012-parent-manages-child.md)).
  Membership is per conversation, not a per-item access list.
- **Removed member** ([accounts 0014](../accounts-and-access/decisions/0014-leaving-and-removing.md),
  [modules 0012](../modules/decisions/0012-removed-member-handler.md)):
  chat's member-removed handler takes them out of every private room; their
  messages and files stay under their name marked removed. A direct message
  with them stays readable for the other member but takes no new messages.
  It is **closed**: posting answers 409 `conversation-closed`, and authors may
  still edit and delete their own messages in it.
- **Permission none:** the member keeps their memberships but sees nothing
  until it is restored ([modules 0009](../modules/decisions/0009-none-hides-the-module.md)).

## Messages

- @mentions, replies, reactions, pins, a typing line, and "Send to chat" from
  other modules ([product 0008](../product/decisions/0008-chat-scope.md)).
- **Text:** plain text, 1 to 4,000 characters, trimmed.
- **Pages:** 50 messages a page, newest first, deleted ones included.
- **Reactions** are emoji, six quick ones plus a fuller set, and bubbles
  carry no member colour ([design-system 0009](../design-system/decisions/0009-emoji.md),
  [0007](../design-system/decisions/0007-member-colours.md)).
- **Editing:** only by its author, at any time; marked "edited"
  ([0007](decisions/0007-edit-and-delete.md)).
- **Deleting:** shows "Message deleted" and removes its files from the disk at
  once, or once a running snapshot ends
  ([architecture 0017](../architecture/decisions/0017-write-once-storage-port.md)).
  They stay in backups until those backups rotate out
  ([installation 0007](../installation/decisions/0007-backups.md)).
- **Seen by:** each member's avatar shows under the last message they read, in
  every conversation. The same read position gives each member their unread
  count and a "New messages" line ([0005](decisions/0005-seen-by.md)).
- **Notifications:** in the app and by web push only, never by email
  ([0006](decisions/0006-no-email.md),
  [notifications](../notifications/spec.md),
  [product 0011](../product/decisions/0011-across-modules.md)).

## Files

- **Any type** may be shared ([0002](decisions/0002-any-file-type.md)).
- **Shown inline:** an image's thumbnail and display copy, which the server
  made.
- **Played in the page:** video and audio, in the page's own player.
- **Download only:** every other file, SVG, HTML and any type the server
  didn't process included.
- Every file the server didn't make, video and audio included, is served with
  `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **Size:** 100 MB per file by default, the instance's limit for every upload
  ([architecture 0008](../architecture/decisions/0008-file-storage.md)); an
  admin changes it in the family settings. Up to 10 files per message
  ([0003](decisions/0003-file-size-and-free-space-reserve.md)).
- **No quota** per member or instance. Every upload through the storage port
  is refused while the data volume's free space is under a reserve, 2 GB by
  default. Admins see chat's storage use per member in settings.
- Files are stored on disk, write-once, and backed up with the database
  ([architecture 0008](../architecture/decisions/0008-file-storage.md),
  [architecture 0009](../architecture/decisions/0009-backups-cover-files.md)).

## Images

- On upload the server turns the image the right way up, strips all metadata
  (location, camera, times), keeps the colour profile, and stores that as the
  original ([0004](decisions/0004-image-copies-without-metadata.md)).
- It makes a thumbnail (about 400 px) and a display copy (about 1600 px); HEIC
  gets JPEG or WebP copies.
- Chat shows thumbnails in the message, opens the display copy on a tap, and
  "Download original" gives the full-size original without metadata.
- sharp (libvips), one image at a time, with its cache off, to fit 2 GB
  ([architecture 0001](../architecture/decisions/0001-minimum-target-server.md)).
- **HEIC:** decoded by the bundled ffmpeg, as the shipped sharp can't. The
  stored original is a full-resolution JPEG (quality about 90, colour profile
  kept, no metadata); "Download original" names it `.jpg`
  ([0009](decisions/0009-heic-decoded-by-ffmpeg.md)).
- **Video:** the bundled ffmpeg strips its metadata, location included, by
  stream copy without re-encoding, and stores that; a poster frame, at most
  1600 px, gives the thumbnail. A failed poster means no thumbnail, never a
  refused upload ([0008](decisions/0008-video-stripped-and-posters-with-ffmpeg.md)).
- ffmpeg runs one job at a time, behind the same limit as sharp.
- **Known gap:** a video or HEIC that ffmpeg can't read (a container other
  than MOV, MP4, Matroska or WebM, or a failed decode) is shared as a plain
  file with its metadata ([0002](decisions/0002-any-file-type.md)).

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent and a Child both start with edit; an admin changes them per member, and a Parent a Child's.

Chat's departures from the default edit and delete
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)) are in
[0007](decisions/0007-edit-and-delete.md):

| Action | Who |
|---|---|
| Read, mark as read (own read position only) | View |
| Post, reply, react, pin | Edit, in a conversation they see |
| Edit a message | Its author only |
| Delete a message in General or a family room | Its author, a Parent or an admin |
| Delete a message in a private room or direct message | Its author only |
| Create, rename a family room | Edit |
| Delete a family room with its messages | Its creator, a Parent or an admin |
| Run a private room | Its members and creator, as above |

- **`can` flags:** each conversation answers what the caller may do with it
  (`post`, `rename`, `delete`, `addMembers`, `leave`), and each message
  (`edit`, `delete`). The server works them out from the same rules it
  enforces, so the web shows only what will succeed
  ([0010](decisions/0010-conversations-and-messages-as-built.md)).

Chat needs no other module: "Send to chat" lives in the other modules and
hides while chat is off ([modules 0007](../modules/decisions/0007-no-module-dependencies.md)).
