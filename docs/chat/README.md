# Chat

The chat module: messages between members, with file and image sharing.

- [spec.md](spec.md): what is known about chat.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [familyhub.pl's chat](../product/research/familyhub-chat.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [live-updates](../live-updates/README.md).
- Reference: not-unreachable's resumable uploads and Range downloads (`docs/design/README.md`).

## Open questions

- One family conversation, group conversations, direct messages, or all three? (Grilling)
- Which files may be shared, how large, and is there a storage quota per instance or member? (Grilling)
- Are images shown as previews and thumbnails, and are they resized or stripped of metadata such as location? (Grilling)
- Where are files kept: on disk, in the database, or in S3-compatible storage? (Grilling, with [architecture](../architecture/README.md))
- Which extras are in: read receipts, typing, reactions, replies, editing and deleting messages? (Grilling)
- How does a member learn of a new message while the app is closed: email, web push, mobile push later? (Grilling)
