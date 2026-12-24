# 0008: Chat scope

Which features chat has now, later and never: familyhub.pl's chat with files
as well as photos, and without its PIN encryption.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl's chat has a "General" conversation, rooms, photos and PIN-based
encryption ([research note](../research/familyhub-chat.md)). The Initiative
asks for file and image sharing. The candidates from other apps are in the
[comparison](../research/other-apps-comparison.md#chat). How each feature
works is for the [chat](../../chat/README.md) domain.

## Decision

**Now**

- A "General" conversation for the family, plus named rooms.
- Photos and other files (adapted: familyhub.pl shares images only).
- @mentions, replies, reactions, editing and deleting one's own messages,
  pinned messages, and a line showing who is typing.
- Polls, with a date poll that can become a calendar event (added 2026-12-22,
  in [Chat: family polls](/tasks/5f83c8bc-b99c-49ea-8c9b-2fabe1d26876)).
- "Send to chat" from the other modules.

**Later**

- Chat about one event, kept with it (TimeTree, Nextcloud Talk).

**Out and never**

- Out: familyhub.pl's encryption with a 4-digit PIN.
- Never: bridges to other chat apps (Nextcloud Talk with Matterbridge).

## Reasons

- familyhub.pl's chat covers a family's talk, and files are part of the
  Initiative's ask.
- The server is the family's own; a 4-digit PIN protects little, and resetting
  it loses the history.
- A family that chats in NotHomeAlone has no need to bridge to another app.

## Alternatives rejected

- **Leaner** (mentions, reactions and pins later): these are cheap once
  messages are live, and expected in any chat.
- **Fuller** (with PIN encryption): the weak protection and lost history
  outweigh the gain on a server the family owns.
