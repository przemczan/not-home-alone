# Chat

The chat module: messages between members in "General", family rooms,
private rooms and direct messages, with file and image sharing.

- [spec.md](spec.md): conversations, messages (replies, mentions, reactions, pins, typing), files and limits, images, links, polls, send to chat from other modules, and who may do what.

## Decisions

- [0001-direct-messages-and-private-rooms.md](decisions/0001-direct-messages-and-private-rooms.md): direct messages and private rooms, seen only by their members.
- [0002-any-file-type.md](decisions/0002-any-file-type.md): any file type; only what the server processed is shown inline.
- [0003-file-size-and-free-space-reserve.md](decisions/0003-file-size-and-free-space-reserve.md): 100 MB per file, 10 per message, no quota but a free-space reserve.
- [0004-image-copies-without-metadata.md](decisions/0004-image-copies-without-metadata.md): images get a thumbnail and a display copy, all without metadata.
- [0005-seen-by.md](decisions/0005-seen-by.md): "Seen by" in every conversation, from each member's read position.
- [0006-no-email.md](decisions/0006-no-email.md): no email for chat; in-app and web push only.
- [0007-edit-and-delete.md](decisions/0007-edit-and-delete.md): only the author edits; Parents and admins delete only in family-wide conversations.
- [0008-video-stripped-and-posters-with-ffmpeg.md](decisions/0008-video-stripped-and-posters-with-ffmpeg.md): video is stripped by stream copy and gets a poster frame, with a minimal ffmpeg in every release.
- [0009-heic-decoded-by-ffmpeg.md](decisions/0009-heic-decoded-by-ffmpeg.md): the shipped sharp can't decode HEIC; ffmpeg does, and the original is stored as a JPEG.
- [0010-conversations-and-messages-as-built.md](decisions/0010-conversations-and-messages-as-built.md): conversations and messages as built: tables, routes, events and their audiences, the removed-member handler, and the seams for later Tasks.
- [0011-replies-reactions-pins-and-typing-as-built.md](decisions/0011-replies-reactions-pins-and-typing-as-built.md): replies, @mentions, reactions, pins and the typing line as built: tables, routes, events, typing over REST, `liveHandlers` and the departures from the Plan.
- [0012-seen-by-unread-and-notifications-as-built.md](decisions/0012-seen-by-unread-and-notifications-as-built.md): read positions, unread counts, "Seen by" and chat's notifications as built: the table, the start rule, the three types, one notification per conversation, withdrawals and `markRead`.
- [0013-files-as-built.md](decisions/0013-files-as-built.md): files in messages as built: the table, the claim of uploads, the files route, deletions and the snapshot hold, storage use, and the seam for image copies.
- [0014-images-and-video-as-built.md](decisions/0014-images-and-video-as-built.md): image copies, HEIC and video as built: the media seam and its one slot, the formats and copies, `FFMPEG_DIR`, the table, the two-step `FilePreparer`, the copy routes, the ffmpeg build and the departures from the Plan.
- [0015-links-in-messages-as-built.md](decisions/0015-links-in-messages-as-built.md): links to other modules' items in messages as built: two columns, the check when sent, no editing, a resolution for each reader, the refetch on module switches, and the known limit on refreshing.
- [0016-polls-as-built.md](decisions/0016-polls-as-built.md): family polls as built: a poll is a message, three tables, voting and closing, the closing notification, the web and "Make an event".
- [0017-messages-another-module-posts.md](decisions/0017-messages-another-module-posts.md): a message keeps the key of the module that posted it, so members' assistants never see it.

## Research

- [polls.html](research/polls.html): the mockup of family polls: the new poll form, the poll in every state, closing, "Make an event" and the texts, in light and dark.
- [polls-android.html](research/polls-android.html): the same for the Android app, on a working phone, with 200% text and the texts still to add.
- [heic-and-video-run.md](research/heic-and-video-run.md): how 0008 and 0009 were measured (native x64, not a Pi), with every command and figure.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Chat scope](../product/decisions/0008-chat-scope.md): product ADR on which features are in now, later and never.
- [familyhub.pl's chat](../product/research/familyhub-chat.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [live-updates](../live-updates/README.md).
- [Architecture 0008](../architecture/decisions/0008-file-storage.md): files on disk in the data volume, tus uploads and Range downloads.
- Reference: not-unreachable's resumable uploads and Range downloads (`docs/design/README.md`).

## Open questions

None.

## Handed to the build

Both Prototype questions the CTO handed to the
[chat build part](../build-plan.md#8-chat) are answered, from figures measured
natively on x64, not on a Pi
([heic-and-video-run.md](research/heic-and-video-run.md)):

- **Video:** stripped by stream copy, with the streams unchanged, and given a
  poster-frame thumbnail, using a minimal ffmpeg that every release and the
  image carry ([0008](decisions/0008-video-stripped-and-posters-with-ffmpeg.md),
  [installation 0023](../installation/decisions/0023-bundled-ffmpeg.md)).
- **HEIC:** the shipped sharp can't decode it on x64 or arm64. The bundled
  ffmpeg decodes it, and the original is stored as a JPEG
  ([0009](decisions/0009-heic-decoded-by-ffmpeg.md)).

"Chat: images and video" built them with the commands, limits and checks
those ADRs hand to it ([0014](decisions/0014-images-and-video-as-built.md)).
Every release and the image now ship that ffmpeg
([installation 0023](../installation/decisions/0023-bundled-ffmpeg.md)). The
checks on real phone files, the media memory figures and a run on a real Pi
are still open ([0023 › Caveats](../installation/decisions/0023-bundled-ffmpeg.md#caveats)).

How a private conversation's messages and read positions reach only its
members is in [live-updates 0006](../live-updates/decisions/0006-chat-conversation-audiences.md).
When the free-space alert fires is decided in
[installation 0017](../installation/decisions/0017-free-space-alert.md); it is
sent as a notification ([notifications 0001](../notifications/decisions/0001-notifications-domain.md)).
