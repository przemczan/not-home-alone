# Chat

The chat module: messages between members in "General", family rooms,
private rooms and direct messages, with file and image sharing.

- [spec.md](spec.md): conversations, messages, files and limits, images, and who may do what.

## Decisions

- [0001-direct-messages-and-private-rooms.md](decisions/0001-direct-messages-and-private-rooms.md): direct messages and private rooms, seen only by their members.
- [0002-any-file-type.md](decisions/0002-any-file-type.md): any file type; only what the server processed is shown inline.
- [0003-file-size-and-free-space-reserve.md](decisions/0003-file-size-and-free-space-reserve.md): 100 MB per file, 10 per message, no quota but a free-space reserve.
- [0004-image-copies-without-metadata.md](decisions/0004-image-copies-without-metadata.md): images get a thumbnail and a display copy, all without metadata.
- [0005-seen-by.md](decisions/0005-seen-by.md): "Seen by" in every conversation, from each member's read position.
- [0006-no-email.md](decisions/0006-no-email.md): no email for chat; in-app and web push only.
- [0007-edit-and-delete.md](decisions/0007-edit-and-delete.md): only the author edits; Parents and admins delete only in family-wide conversations.

## Research

None yet.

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

These Prototype questions depend on the real container image and library
builds, so the CTO handed them to the first Task of the
[chat build part](../build-plan.md#8-chat). It writes its answers as chat ADRs
and measures what ffmpeg adds to the image size and to memory on the 2 GB
Raspberry Pi. Nothing waits on them meanwhile: a HEIC or video the server can't
process is still shared as a plain file
([0002](decisions/0002-any-file-type.md)).

- How are a video's metadata, location included, stripped without re-encoding, which needs ffmpeg in the image, and does video get a poster-frame thumbnail ([0004](decisions/0004-image-copies-without-metadata.md))? (Prototype)
- Does the sharp build shipped for arm64 and x86-64 decode HEIC, whose HEVC codec its prebuilt binaries leave out, or else is it sharp with a system libvips/libheif, or HEIC shown as a file only ([0004](decisions/0004-image-copies-without-metadata.md))? (Prototype)

How a private conversation's messages and read positions reach only its
members is in [live-updates 0006](../live-updates/decisions/0006-chat-conversation-audiences.md).
When the free-space alert fires is decided in
[installation 0017](../installation/decisions/0017-free-space-alert.md); it is
sent as a notification ([notifications 0001](../notifications/decisions/0001-notifications-domain.md)).
