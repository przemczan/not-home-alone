# Chat spec

Chat is a module for messages between members: "General", family rooms,
private rooms and direct messages, with files, images and polls. Open
questions are in the [README](README.md#open-questions).

## The module

- One of the five initial modules; it can be switched off for the whole
  instance ([modules](../modules/spec.md)).
- familyhub.pl's chat is the model, with files as well as photos and without
  its PIN encryption ([product 0008](../product/decisions/0008-chat-scope.md)).
- Messages, their edits, deletes, reactions, pins and poll votes, read
  positions and typing arrive live; a private conversation's events reach only its members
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
- **Deleting a room** deletes all its messages, with their mentions,
  reactions, pins and [polls](#polls).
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
  messages and files, and their reactions, pins, poll votes and mentions, stay
  under their name marked removed. A direct message
  with them stays readable for the other member but takes no new messages.
  It is **closed**: posting answers 409 `conversation-closed`, and authors may
  still edit and delete their own messages in it.
- **Permission none:** the member keeps their memberships but sees nothing
  until it is restored ([modules 0009](../modules/decisions/0009-none-hides-the-module.md)).

## Screens

The [mockup](research/chat-redesign.html) shows every screen and state.

- **From 768px:** the list of rooms and people sits beside the open
  conversation. `/chat` shows "Pick a conversation"; `/chat/<id>` opens one
  beside the list, which stays mounted with its search and scroll position.
- **Below 768px:** `/chat` is the list; opening an item shows the
  conversation full screen with a back arrow, and the bottom bar is hidden
  while the composer shows. Action menus open as sheets, and a long press on
  a message opens its reactions and actions in one.
- **The list:** search at the top, then **Rooms** (General first, then family
  and private rooms, with "New room") and **People** (every active member).
  Each item shows its unread count, and its name in bold when unread. A
  view-only member sees only the people they already have a direct message
  with; a removed member's closed direct message shows muted.
- **Last message:** the API gives each conversation `lastMessage`, its newest
  message that isn't deleted (author, first line cut to 140 characters with a
  mention kept whole, file count, time), or null; the mobile list shows it.
- **One click on a person** opens the direct message with them, or makes it
  and opens it (one per pair), with no dialog. A new direct message the other
  member makes shows up live under People.
- **Switching:** a conversation and its messages are prefetched on hover or
  focus. ↑/↓ move within the list and Alt+↑/↓ open the previous or next
  conversation. Each conversation keeps its own unsent draft.
- **The conversation:** a header with the name, member count or "Direct
  message", pins and an actions menu (members open in a sheet). Messages by
  the same author within 5 minutes form a group, with the avatar and name on
  the first only; day separators and a "New messages" line split them.
- **States:** a new direct message ("Say hi to …"), an empty room, loading,
  error, a closed direct message (no composer, a line saying why), view only
  (a line in place of the composer) and "no longer available" when an open conversation is
  hidden or deleted.

## Messages

- @mentions, replies, reactions, pins, a typing line, and "Send to chat" from
  other modules ([product 0008](../product/decisions/0008-chat-scope.md)).
  "Send to chat" posts a message with a link to another module's item
  ([Links](#links)).
- **Text:** plain text, 1 to 4,000 characters, trimmed. It may be empty when
  the message has files or a link; a message needs text, files or a link.
- **Pages:** 50 messages a page, newest first, deleted ones included.
- **Replies:** a message may answer one other message in the same
  conversation. It shows a quote of it: the author and the first 200
  characters of its text. The target must be in the conversation and not
  deleted, else the post answers 404. What a reply answers never changes, and
  editing the reply doesn't change it. Once the original is deleted the quote
  reads "Message deleted".
- **@mentions:** a mention is the token `<@memberId>` in the text, never the
  name, so a renamed member shows their new name and a removed one shows
  "Name (removed)" ([design-system 0014](../design-system/decisions/0014-comments-and-mentions.md)).
  The server keeps a mention only for an active member who is in the
  conversation's audience and isn't the author. Any other token stays in the
  text and is never an error. Editing a message rebuilds its mentions. A mention
  notifies the member (see Notifications below).
- **Reactions** are a fixed set of emoji: six quick ones (👍 ❤️ 😂 😮 😢 🙏)
  plus a fuller set in groups (smileys, hearts, hands, celebration, everyday),
  drawn by the device's emoji font. A member may give several emoji to one
  message; each is a toggle. Any other emoji answers 422 `validation-failed`
  with the reason `unknown-reaction`. Bubbles carry no member colour
  ([design-system 0009](../design-system/decisions/0009-emoji.md),
  [0007](../design-system/decisions/0007-member-colours.md)).
- **Pins:** anyone with edit pins and unpins any message in a conversation
  they see, whoever pinned it. There is no limit, and a message has at most
  one pin. Pinning a pinned message, or unpinning one that isn't, changes
  nothing and sends no event. The conversation shows a bar with the pinned
  messages.
- **A closed direct message is frozen** for replies, reactions, pins and
  typing too: each answers 409 `conversation-closed`.
- **The typing line:** the composer tells the conversation at most every 3
  seconds while the text isn't blank. Others see "is typing" for 5 seconds
  after the last sign, or until that member's message arrives. It is never
  stored.
- **Editing:** only by its author, at any time; marked "edited"
  ([0007](decisions/0007-edit-and-delete.md)). It changes the text only, never
  the files, the link or the message replied to. The text may be cleared only
  on a message that has files or a link. A [poll](#polls) can't be edited.
- **Deleting:** shows "Message deleted" and removes its files from the disk at
  once, or once a running snapshot ends
  ([architecture 0017](../architecture/decisions/0017-write-once-storage-port.md)).
  They stay in backups until those backups rotate out
  ([installation 0007](../installation/decisions/0007-backups.md)).
  It also drops the message's mentions, reactions, pin and poll. Replies to it
  keep their quote, which reads "Message deleted".
- **Read position:** each member has one position per conversation, the last
  message they read. Only that member sets it, with view, even in a closed
  direct message. It only moves forward: setting it to a message at or before
  the current one doesn't move it and sends no event, though it still marks
  read the chat notifications up to the position. The message must be in the conversation,
  else 404; a deleted message may be read. Posting a message moves the
  author's own position to it, in the same transaction. A conversation the
  caller can't see answers 404 for every read route, Parents and admins too.
- **Unread messages** are other members' messages, not deleted, after the
  member's position. With no position, they start after the member's starting
  point: the later of when they joined the family and, in private rooms and
  direct messages, when they were added. A member added later sees the
  history, but not as unread, and a new family member doesn't find General full
  of unread messages. The conversation shows the count, the last read message
  and the first unread message. The conversations list shows the name in bold
  with a count badge ("99+" above 99), and the Chat navigation entry shows the
  total over every conversation the member sees.
- **Seen by:** each member's avatar shows under the last message they read, in
  every conversation ([0005](decisions/0005-seen-by.md)), for the
  conversation's current audience: the active members of General and family
  rooms, the members of a private room or direct message. The web hides the
  viewer, the author under their own message and removed members, shows up to
  4 avatars then "+N", and labels them "Seen by Ola, Jan". A "New messages"
  line sits above the first unread message, fixed when the conversation is
  opened and kept while the page stays open. The web marks messages read while
  the page is visible: on opening, on each live message and when the tab
  becomes visible again.
- **Notifications:** in the app and by web push only, never by email
  ([0006](decisions/0006-no-email.md),
  [notifications](../notifications/spec.md),
  [product 0011](../product/decisions/0011-across-modules.md)). Four types,
  all on by default and each switchable on Account › Notifications:
  - `chat.room-message`: a message in General or a family room;
  - `chat.private-message`: a message in a private room or direct message;
  - `chat.mention`: a message that mentions the member, sent instead of the
    message type to that member;
  - `chat.poll-closed`: a [poll](#polls) was closed.

  For a message, the recipients are the conversation's audience minus the author; the platform
  then drops members with chat off, permission none or the type off, and
  applies quiet hours. A notification never carries message text: it says how
  many new messages there are and who sent the latest, or, for a mention, who
  mentioned the member and where. There is one message notification per
  conversation: a new message replaces the earlier one, and its count is the
  member's unread count. It opens the conversation.
- **Withdrawing:** deleting a message withdraws its mention and closed-poll
  notifications, and a member's message notification once their unread count
  there is 0. Deleting a conversation withdraws all its notifications for
  everyone. Leaving a private room withdraws the leaver's. Reading marks them read: moving the
  position marks read the mentions and closed polls at or before it, and the
  conversation's notification once the unread count reaches 0.
- **Known gap:** a member reading on one device can still get a push on
  another, as the server doesn't track what is on screen.
- **Deleting data:** read positions are deleted with their conversation, on
  leaving a private room (the leaver's), when a member is removed, and by
  deleting the family's data
  ([0012](decisions/0012-seen-by-unread-and-notifications-as-built.md)).

## Files

- **Any type** may be shared ([0002](decisions/0002-any-file-type.md)).
- **Up to 10 files** per message, each uploaded through the platform's tus
  uploads and attached when the message is posted. A message may be files
  only, with no text.
- **Edit:** an edit changes the text only, never the files; to remove a file,
  delete the message. The text may be cleared only on a message that has
  files or a link.
- **Shown inline:** an image's thumbnail and display copy, which the server
  made ([Images](#images)), and a video's poster frame, shown in its player
  until it plays.
- **Played in the page:** video and audio, in the page's own player, with a
  Download link.
- **Download only:** every other file, SVG, PDF, HTML and any type the server
  didn't process included.
- **The route:** files are served only by `/api/v1/chat/files/:fileId`, never by
  the generic `/api/v1/files/:fileId`, which answers 404 for them. Every file
  the server didn't make, video and audio included, is served with
  `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`, so a
  browser never opens a member's SVG or HTML as a page of this site
  ([0002](decisions/0002-any-file-type.md)). Range, `ETag` and `HEAD` work.
- **Who can download:** the members who see the conversation. A Parent or an
  admin gets no bypass: a file in a conversation they can't see, or of a
  deleted message, answers 404, as an unknown file does.
- **Copies:** an image's thumbnail and display copy are served inline, with
  the same access rule, by `GET` and `HEAD /api/v1/chat/files/:fileId/thumbnail`
  and `/display`; the original stays an attachment. Every other path to a copy
  answers 404, the generic files route included.
- **Size:** 100 MB per file by default, the instance's limit for every upload
  ([architecture 0008](../architecture/decisions/0008-file-storage.md)); an
  admin changes it in the family settings. A file over it is refused at upload
  with 413, and `Tus-Max-Size` names the limit.
  Up to 10 files per message
  ([0003](decisions/0003-file-size-and-free-space-reserve.md)).
- **Refused when posting** (422 `validation-failed`): `message-empty` (no text
  and no files or link), `too-many-files`, `duplicate-file`, and
  `file-not-usable` (a file that isn't the member's own finished, unexpired,
  unattached upload). Nothing is posted.
- **No quota** per member or instance. Every upload through the storage port
  is refused (507) while the data volume's free space is under a reserve, 2 GB by
  default. Admins see chat's storage use per member in Settings › Files: the
  files attached to the messages each member wrote, removed members included.
- **Unsent uploads:** a file picked but never sent is deleted from the disk
  within 24 hours, with its upload.
- **Deleting:** deleting a message, a conversation or the module's data deletes
  its files, from the database at once and from the disk after the commit. A
  snapshot keeps them until it is released
  ([0013](decisions/0013-files-as-built.md)).
- Files are stored on disk, write-once, and backed up with the database
  ([architecture 0008](../architecture/decisions/0008-file-storage.md),
  [architecture 0009](../architecture/decisions/0009-backups-cover-files.md)).

## Search

The server finds messages the app hasn't loaded, and a conversation's files, 50
a page with how many there are in all. Each word typed must be the start of a
word of the text, without case, accents or punctuation: "lodz" finds "Łódź".

- **Messages** are found by their text, newest first, in one conversation or in
  every one the member sees. A deleted message is never found, nor a mention by
  the name it shows, as the text holds only the member's id.
- **Files** of one conversation are found by name, or all listed when nothing is
  typed, the newest message's first. They come in two groups: photos and videos,
  and other files, audio among them. A photo the server couldn't prepare is one
  of the other files, as it shows in its message.

Nobody finds anything in a private room or direct message they aren't in, a
Parent or an admin included. Search needs only view.

A search reads every message it looks through, with no index: 50,000 messages
take about half a second.

## Clearing chat history

An admin frees space in Settings › Files › Clear chat history, shown while chat
is on. It takes from every conversation of the family, private rooms and
direct messages included, and can't be undone. One of three:

- **Files older than 30 days:** the files of messages posted more than 30 days
  ago go; the messages keep their text and link. A message with only files is
  deleted.
- **Messages and files older than 30 days:** those messages are deleted as a
  member deletes one: each shows "Message deleted", with its files, reactions,
  pin, poll and notifications gone.
- **Everything:** every conversation is deleted with all its messages and
  files, as deleting a room does. General is made again, empty, on first use.

Before clearing, the dialog says how many files, bytes, messages and
conversations it takes (`GET /api/v1/chat/history/clearing`); clearing
(`POST`) needs a recent sign-in, and "Everything" an extra "I understand" tick.
Files leave the disk after the commit, unless a snapshot holds them. Members
see the change live: one message event per conversation, so their apps reload
its messages. The clearing goes in the audit log as `chat.history-cleared`,
with what was cleared and how much. Anyone but an admin is `forbidden`.

## Images

- **Formats:** JPEG, PNG, WebP, AVIF, GIF (an animated one stays animated) and
  TIFF, found from the file's bytes, never from the type the client declared.
  HEIC and video are below. SVG, PDF and every other type stay downloads.
- On upload the server turns the image the right way up, strips all metadata
  (location, camera, times), keeps the colour profile, and stores that as the
  original, in the image's own format: JPEG at quality 90, PNG and TIFF
  lossless, WebP at 90, AVIF at 70, GIF as it is
  ([0004](decisions/0004-image-copies-without-metadata.md)).
- It makes a thumbnail (at most 400 px on the long side) and a display copy
  (at most 1600 px), both WebP at quality 80, never enlarged. Each is a stored
  file of its own, with the image's width and height.
- Chat shows the thumbnail in the message, opens the display copy on a tap,
  with the name, "Download original" and Close, and "Download original" gives
  the full-size original without metadata.
- sharp (libvips) does the work, one image at a time, with its cache off, to
  fit 2 GB
  ([architecture 0001](../architecture/decisions/0001-minimum-target-server.md)).
  An image over 100 megapixels is not decoded.
- **HEIC:** decoded to PNG by the bundled ffmpeg, as the shipped sharp can't.
  The stored original is a full-resolution JPEG (quality 90, colour profile
  kept, rotation applied, no metadata); "Download original" names it `.jpg`
  in place of `.heic` or `.heif`. The copies are the same as above. AVIF stays
  with sharp ([0009](decisions/0009-heic-decoded-by-ffmpeg.md)).
- **Video:** MOV, MP4, Matroska and WebM, found by ffprobe. The bundled ffmpeg
  strips its metadata, location included, by stream copy without
  re-encoding, into the same kind of container, with its rotation kept and
  the index at the front (`faststart`). A poster frame (at 1 s, or at half the
  duration of a video under 2 s; at most 1600 px, never enlarged) gives the
  thumbnail and display copy. A failed poster means no copies, never a
  refused upload ([0008](decisions/0008-video-stripped-and-posters-with-ffmpeg.md)).
- **One job at a time:** images, HEIC, video and avatars share one slot. A
  file that waits more than 30 seconds for it is refused with 503 and
  `Retry-After`, and the member sends it again. ffmpeg is stopped after 60
  seconds a run.
- **`FFMPEG_DIR`:** the absolute folder holding `ffmpeg` and `ffprobe`. It
  defaults to the release's `ffmpeg/bin`. At start the server checks once
  that both can be run; if not, it logs one warning naming the folder and
  video and HEIC are shared as plain files. The server still starts.
- **Known gap:** a video or HEIC that ffmpeg can't read (a container other
  than MOV, MP4, Matroska or WebM, a failed decode, or ffmpeg missing), and an
  image that sharp can't decode or that is over the pixel limit, is shared as
  a plain file with its metadata ([0002](decisions/0002-any-file-type.md)).

## Links

A message may hold one link to an item of another module: a shopping list, a
note, a task or a calendar event
([modules 0017](../modules/decisions/0017-links-as-built.md)).

- **Stored** as the module's key and the item's id, never a title or an
  address, with optional text. A message needs text, files or a link.
- **Checked when sent:** the link is resolved for the sender, and anything but
  `available` is refused with 422 `validation-failed` and the reason
  `link-not-available`. Nothing is posted. That covers an unknown module, a
  module with no link target (chat included), a module that is switched off,
  permission none, and an item that is gone or private to someone else. The
  sender learns nothing they couldn't already see.
- **Never edited:** only the text can be edited, as with files and the message
  replied to. Deleting a message clears its link; it answers `link: null`.
- **Resolved for each reader:** the API never returns the stored link. It
  returns the caller's `ResolvedLink`: `available` with the title and path,
  `switched-off`, or `not-available`. It does so on the message, on the quote
  of the message replied to, on a conversation's `lastMessage` and on pins.
  Each answer resolves each item once. Chat reaches the platform's
  `ModulePlatform.links` through its own port and adapter and imports no other
  module
  ([modules 0008](../modules/decisions/0008-links-between-modules.md)).
- **Kept while the module is off:** the link stays stored and shows as
  switched off. Switched back on, it works again.
- **Shown:** in a message bubble the link sits above the files and text, as
  the shared link component. The reply quote, the pin bar, the phone's action
  sheet and the "Replying to" bar are buttons, so they show one plain line
  with no link: the title, or the state's label. The pins drawer shows the full
  link under the pin, outside its button. A link-only message's `lastMessage`
  has `text: ""`, `fileCount: 0` and the resolved `link`.
- **Notifications don't change:** a message notification never carries message
  text, so it never carries the item's title.
- **Live:** there is no event for links, as they are resolved on read. The web
  also fetches its messages, pins and conversations again on `module-switched`
  and `permissions-changed`.
- **Known limit:** a linked item that is renamed, deleted or made private
  shows its new state only on chat's next fetch: any chat event, opening the
  conversation, or reconnecting
  ([0015](decisions/0015-links-in-messages-as-built.md)).
- **Posted** by [Send to chat](#send-to-chat) in the other modules.

## Polls

A member asks a question and the others vote. A poll is a message whose text is
the question, so replies, pins and `lastMessage` show it. The web's
[mockup](research/polls.html) and the Android app's
[mockup](research/polls-android.html) show every screen and state
([0016](decisions/0016-polls-as-built.md)).

- **The question:** plain text, 1 to 120 characters, trimmed. A mention token
  in it is refused. A poll has no files and no link and isn't a reply.
- **Options:** 2 to 10 different ones (case is ignored), all of one kind: text
  (1 to 80 characters, in the author's order), days, or days with times on the
  family's clock (both in time order).
- **One choice or several**, set when the poll is made. A posted poll never
  changes: it can't be edited, only deleted.
- **Voting** needs edit on chat, and a closed direct message takes no votes. A
  member sends their whole vote, so they may change it or take it back while
  the poll is open. Everyone in the conversation sees who voted for what. A
  removed member's votes stay.
- **Closing:** by the author, and in General and family rooms also by a Parent
  or an admin, as for [deleting a message](#who-may-do-what). The author may
  close one in a closed direct message. A closed poll takes no votes and can't
  be reopened.
- **The notification:** closing sends `chat.poll-closed`, in the app and by
  push, to the conversation's active members except the one who closed it,
  after the commit. It never holds the question. Its item is the message, and
  it opens the conversation. It is withdrawn when the message or conversation
  is deleted, when chat history is cleared of it, and for a member who leaves
  the private room.
- **Routes:** a poll is posted as `poll` on a new message, and a message answers
  its `poll`, with the options, voters, closing and the caller's `can.vote` and
  `can.close`. `PUT /api/v1/chat/messages/:messageId/poll/vote` takes the option
  ids chosen, none to take the vote back, and `POST …/poll/close` closes it.
  Changes send [`chat.poll-changed`](../live-updates/spec.md#chat-events).
- **Refusals:** a new poll answers 422 `validation-failed` with the reason
  `poll-question`, `poll-options`, `poll-option`, `poll-option-twice` or
  `poll-alone`. A vote answers, in this order: 404 for a message the member
  can't see, that is deleted or has no poll; 409 `conversation-closed`; 403;
  409 `poll-closed`; 422 `poll-option-unknown` or `poll-one-choice`. A
  view-only member is refused before that, with `module-permission-too-low`.
- **On the web:** a button beside the composer's paperclip opens the form. A
  date and time row with only one of the two is an error; empty rows are left
  out. A vote saves on tap and shows at once, and is put back if it fails;
  votes are sent one after another. "Close the poll" is on the card for the
  author only, and in the message's menu or sheet for everyone who may close.

**Make an event.** A closed poll of days, or of days with times, that has votes
offers "Make an event" while Calendar is on and the member has edit on it,
whatever their chat permission, in a closed direct message too.

- The option with the most votes is used; on a tie the member picks among the
  tied ones.
- It opens Calendar's new event form with the date (all day) or the date and
  time, and the question as the title. Nothing is saved until the form is
  saved. The event is shared with the family unless marked private, even when
  the poll was in a private conversation.
- Chat takes the form from the web surface's `newEvent` slot, in the app from
  `ModuleEntry.newEvent`, and never names Calendar
  ([modules 0020](../modules/decisions/0020-new-event-through-the-shell.md),
  [mobile-app 0031](../mobile-app/decisions/0031-new-event-form-through-the-shell.md)).

**Not in this version:** anonymous polls, a closing time, options added by
others, reopening.

## Send to chat

A shopping list, a shared note, a task, a calendar event and a family place
have a "Send to chat" action: in their ⋯ menu, and on the web's place page
as a button at the pane's foot. It posts a message that holds a link to the
item, in a conversation the member picks.

- **Where it shows:** only while chat is switched on and the member has edit
  on chat, as posting needs edit. Never on a private item (a private list,
  note, task or event); a family place is never private. Sending also needs
  view on the item's own module. Each module's spec says where its action
  sits.
- **The dialog** is shared by the five modules: a dialog from 768px, a bottom
  sheet on a narrow window, and in the app a panel in a dock of its own over
  the item's screen. It previews the item as a link chip and lists only
  existing conversations where the member can post (`can.post`): the rooms,
  General first and preselected, then the people (direct messages), named as
  the chat list names them. The app keeps rooms and people in one
  list. The one the member opened or sent to last comes first and is picked,
  or the one with the latest message when none was used since the app started.
  It never makes a new direct message.
- **Text:** optional, trimmed, up to the text limit of a message, with no
  mention picker. A repeating event's text starts with the opened
  occurrence's date and time, which the member may change or clear.
- **Send** posts a message with the link `{ module, itemId }` and the text,
  or no text when it is empty, as in [Links](#links). The dialog closes and a
  toast, "Sent to *conversation*", offers "Open chat", which leads to that
  conversation. The member stays on the item.
- **Refusals** show in the dialog and post nothing: the link isn't available,
  the conversation is closed, chat is switched off, or the permission is too
  low. Any other error shows the common message.
- **Live:** if chat is switched off, or the member's chat permission drops
  below edit, while the dialog is open, it says so and Send is disabled, with
  only Close left. The menu item appears or goes on an open page with no
  reload.
- **Offline:** the menu item and Send are disabled, with "Needs a connection".
  Nothing waits in an outbox.
- **Family post:** Location's check-in may also be posted to General by a
  member with edit on chat, as a message with their own words ("I'm home · At
  Home") and a link to the family place when they are at one, never their
  position. Chat offers it to the platform's `familyPost` slot, so Location
  never names chat: the post is checked before anything is sent (chat switched
  off, or no edit on it, refuses the check-in), it commits with the check-in's
  notification or not at all, and its live event and notifications go out after
  that. The message keeps the key of the module that posted it, and members'
  assistants never see it
  ([0017](decisions/0017-messages-another-module-posts.md)). General is made if
  nobody has listed the conversations yet
  ([modules 0019](../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md),
  [location spec](../location/spec.md#features)).
- **How it is built:** chat offers the dialog through the web surface's
  `itemAction` slot. The shell only routes it, and never names chat. It hides
  the action while chat isn't open to the member, on private items and on
  chat's own items. The item modules import only the shell's hook, never
  chat ([modules 0018](../modules/decisions/0018-item-actions-through-the-shell.md),
  [modules 0008](../modules/decisions/0008-links-between-modules.md),
  [modules 0016](../modules/decisions/0016-required-modules.md),
  [architecture 0004](../architecture/decisions/0004-module-layers.md)).

## Today card

The card `unread` on the Today screen ([modules](../modules/spec.md#today-cards)):

- Conversations with unread messages, newest first, at most 5, then "N more",
  which opens Chat.
- Each row has the conversation's name, an unread badge and a summary of the
  last message.
- **Reads:** only `listConversations`, so the member sees only conversations
  they are in.
- Kept current by chat's `liveQueries`. It has loading, empty and error
  states, in English and Polish.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent and a Child both start with edit; an admin changes them per member, and a Parent a Child's.

Chat's departures from the default edit and delete
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)) are in
[0007](decisions/0007-edit-and-delete.md):

| Action | Who |
|---|---|
| Read, mark as read (own read position only) | View |
| Post, reply, react, pin, vote in a poll | Edit, in a conversation they see |
| Close a poll | As deleting its message |
| Edit a message | Its author only |
| Delete a message in General or a family room | Its author, a Parent or an admin |
| Delete a message in a private room or direct message | Its author only |
| Create, rename a family room | Edit |
| Delete a family room with its messages | Its creator, a Parent or an admin |
| Run a private room | Its members and creator, as above |

- **`can` flags:** each conversation answers what the caller may do with it
  (`post`, `rename`, `delete`, `addMembers`, `leave`), and each message
  (`edit`, `delete`, `reply`, `react`, `pin`), and a poll (`vote`, `close`).
  The server works them out from the same rules it enforces, so the web shows only what will succeed
  ([0010](decisions/0010-conversations-and-messages-as-built.md),
  [0011](decisions/0011-replies-reactions-pins-and-typing-as-built.md)).
- A member who can't see a conversation gets 404 for its messages' replies,
  reactions, pins and polls too, a Parent or an admin included.

Chat needs no other module: "Send to chat" shows in the other modules only
while chat is on and the member has edit on chat, and chat imports no other
module, resolving a link through the platform
([modules 0007](../modules/decisions/0007-no-module-dependencies.md),
[Links](#links), [Send to chat](#send-to-chat)).

## On the phone

The mobile app's chat behaves as the web's, with the same rules and
permissions, laid out by the [UI guidelines](../mobile-app/ui-guidelines.md) as
[designed](../mobile-app/design/new-design.html). [Polls](#polls) are laid out
as in their own [mockup](research/polls-android.html).

- **The chats** are one list, General first, then by the latest message. The
  options filter it to unread chats, rooms or people, and the filter shows as
  a chip under the title. Typing in the dock finds a chat, searches every
  chat's messages on the server, or makes a room with that name. The plus
  picks someone to write to, or makes a room.
- **In a chat** the dock's field writes the message, and its plus sends a file
  or a [poll](#polls-on-the-phone) and turns into Send while writing. "128 new" jumps to the first unread
  message. The status line says who is typing or what is being sent.
- **A chat's options** hold Search, Pinned, Files and Members, each a screen
  of its own, then what the member may change. A found message, a pin or a
  picture opens the chat at its message. The server has no page around a
  message, so the app loads older pages until it reaches it.
- Conversations, messages and drafts stay in memory only
  ([mobile-app 0006](../mobile-app/decisions/0006-secure-storage-cache-offline.md)).
  Only uploads not yet sent are kept on the phone: each one's tus address
  and offset in Room and a copy of its file in the app's cache, so it can
  resume. Signing out deletes both.
- **Tap** a message, or hold it, for six quick reactions and its options;
  **swipe right** replies. Holding a chat in the list opens its options.
- **Copy** shows "Copied" only below Android 13, where the system doesn't
  confirm it.
- The Chat tab's badge shows the member's unread messages over every
  conversation.

### Polls on the phone

- **New poll** is a row in the panel the message field's plus opens, under the
  files. It isn't offered while replying, editing or offline.
- **The form** rises in the dock: the question, then text options, days, or
  days with times, and one choice or several. Several is preset for days.
  Turning the phone keeps the form, and closing a changed one asks first.
- **Voting:** a tap on an option votes, changes the vote or takes it back. The
  vote shows at once, and is put back with a snackbar if it fails. After a
  refusal, as for a poll closed meanwhile, the poll is loaded again. What the
  member may vote in or close comes only from the server's `can.vote` and
  `can.close`.
- **Who voted:** "N voted" opens who voted for what, kept live.
- **Close the poll** is only in the message's options, for the author too, and
  asks first. A poll has no Edit.
- **Read only:** offline, and for a view-only member, the options are flat and
  can't be tapped
  ([mobile-app 0030](../mobile-app/decisions/0030-votes-and-controls-inside-a-row.md)).
- **Make an event** shows on a closed date poll with votes. It is hidden
  offline, and when no open module offers `newEvent` with the member's edit. It
  opens the new event form over the chat, with the question as the title and
  the winning date; on a tie the member first picks among the tied dates.
  Closing the form, or the saved event, returns to the chat. Saved state keeps
  only the message's and the option's ids, never the question.

### Files on the phone

- **Attach**: the dock's plus opens a panel with Camera (the system camera
  app, for a photo or a video), Photos and videos (Android's photo picker, up
  to 10) and Files (the system file picker). The app asks for no camera or storage permission.
  On iOS these are the system's own too, and only the camera asks for a
  permission ([0036](../mobile-app/decisions/0036-files-photos-and-sharing-on-ios.md)).
  Sharing from another app is the fourth way in, on Android only. It takes
  images, videos, any file and plain text, and opens "Send to a chat": what
  was shared, the conversations with the one used last picked, as in
  [Send to chat](#send-to-chat), and a message to add. The cross and Back drop
  the share. Signed out, the app signs in first and
  comes back to it. With chat off or view only, nothing can be sent, and it
  offers to go to Today.
- **Uploads**: a picked file is copied into the app's cache, then sent
  through tus at once, two files at a time, and shows under "Being sent" at
  the end of the chat. A lost signal pauses an upload; it goes on from the
  server's offset when the signal returns, or when the app opens again
  after Android closed it, until the server's `Upload-Expires`. X cancels a
  running upload with tus `DELETE`. A 413 names the limit from
  `Tus-Max-Size` and can only be removed; a 507 says to ask an admin and
  offers "Try again", as does any other failure. Once every file is uploaded,
  one message posts them, up to 10, without a text; what the member writes
  meanwhile goes as a message of its own. Files shared in carry the message
  typed there, unless Android closes the app before they are sent.
- **In bubbles**: images and video posters come from the server's
  thumbnails, through Coil with the bearer token. Other files are rows with
  their name and size. Tapping a video or a file saves its original to
  Downloads: through MediaStore from Android 10, and through the system's
  save dialog on Android 8 and 9. The server stripped the metadata already
  ([0004](decisions/0004-image-copies-without-metadata.md)), so the phone
  strips nothing.
- **Image viewer**: a message's images on black, or a chat's from its Files,
  with pinch and double-tap zoom, pan, and a sideways swipe between images. A
  tap hides the header and the dock, and another brings them back. A swipe up
  or down or Back closes it. Its wide button replies when it was opened from
  the chat, and shows the message in the chat when opened from Files or
  Pinned. Sharing hands the display copy to Android's share sheet; saving
  takes the original. The zoom is Telephoto's
  `zoomable`, which is multiplatform, Apache-2.0 and holds no Google code.
