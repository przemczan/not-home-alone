# 0005: "Seen by" in every conversation, from each member's read position

Each member's avatar shows under the last message they read, in every
conversation. The same read position gives the unread count and the "New
messages" line.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

familyhub.pl has no read receipts
([research](../../product/research/familyhub-chat.md#not-seen)). Typing,
reactions and replies are decided
([product 0008](../../product/decisions/0008-chat-scope.md)). An unread count
needs each member's read position anyway.

## Decision

- Chat keeps each member's **read position** per conversation: the last
  message they read.
- **Seen by:** each member's avatar shows under the last message they read, in
  General, rooms, private rooms and direct messages alike. Members see only
  the read positions of conversations they see.
- **Unread:** the same position gives each member their unread count and a
  "New messages" line.

## Reasons

- In a family "seen by" tells a parent the message reached the child, which
  is most of why it is sent.
- The read position is needed for unread counts anyway, so it costs little.

## Alternatives rejected

- **Unread counts for oneself only:** a parent can't tell whether a child read
  "come home now".
- **"Seen by" in direct messages only:** the same question arises in a family
  room.
