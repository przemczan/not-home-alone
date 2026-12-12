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
- [Chat scope](../product/decisions/0008-chat-scope.md): product ADR on which features are in now, later and never.
- [familyhub.pl's chat](../product/research/familyhub-chat.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [live-updates](../live-updates/README.md).
- [Architecture 0008](../architecture/decisions/0008-file-storage.md): files on disk in the data volume, tus uploads and Range downloads.
- Reference: not-unreachable's resumable uploads and Range downloads (`docs/design/README.md`).

## Open questions

- Are there direct messages between two members, and rooms open to chosen members only? "General" and rooms are [decided](../product/decisions/0008-chat-scope.md). (Grilling)
- Which files may be shared, how large, and is there a storage quota per instance or member? (Grilling)
- Are images shown as previews and thumbnails, and are they resized or stripped of metadata such as location? (Grilling)
- Are there read receipts? Typing, reactions, replies, editing and deleting are [decided](../product/decisions/0008-chat-scope.md). (Grilling)
- Is email also used to tell a member of a new message while the app is closed? Web push is [decided](../product/decisions/0011-across-modules.md). (Grilling)
- Where does chat depart from the default meaning of edit and delete ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), such as who may edit or delete another member's message, or post with view only? (Grilling)
