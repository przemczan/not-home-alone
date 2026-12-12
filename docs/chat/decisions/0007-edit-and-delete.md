# 0007: Chat's departures from the default edit and delete

View reads only. Only a message's author edits it. In General and family rooms
a Parent or an admin may also delete it; in private conversations only the
author.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

By default every change to a shared item needs edit, and deleting it is for
its owner, a Parent or an admin; a module states where it departs from this
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md),
[accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Editing and deleting one's own messages is decided
([product 0008](../../product/decisions/0008-chat-scope.md)); familyhub.pl has
a separate right to delete others' messages
([research](../../product/research/familyhub-chat.md#sharing-and-who-sees-what)).
Direct messages and private rooms are seen only by their members
([0001](0001-direct-messages-and-private-rooms.md)).

## Decision

**Departures**

- **View** reads, and marks messages as read, which changes only the member's
  own read position ([0005](0005-seen-by.md)). Nothing else.
- **Editing a message:** its author only, at any time; it is marked "edited".
- **Deleting a message** in a direct message or a private room: its author
  only.
- **Private rooms** are run by their members and creator
  ([0001](0001-direct-messages-and-private-rooms.md)).

**Default kept**

- Posting, replying, reacting and pinning need edit.
- Deleting a message in General or a family room: its author, a Parent or an
  admin.
- Creating and renaming a family room need edit; deleting one, with all its
  messages, is for its creator, a Parent or an admin.

**A deleted message** shows "Message deleted". Its files leave the disk at
once, but stay in backups until those backups rotate out
([installation 0007](../../installation/decisions/0007-backups.md)).

> A deleted message's files leave the disk at once but stay in backups until
> those backups rotate out; say so in the spec. (the answerer)

## Reasons

- Words are the author's own, so nobody else rewrites them; the default would
  let any member with edit do it.
- A Parent or an admin may still take down a message in a family-wide
  conversation, as accounts 0011's delete rule says.
- Private conversations stay private, so only their members act in them.
- View as read-only keeps the three levels meaningful.

## Alternatives rejected

- **View may also react:** blurs view and edit for little gain.
- **Only the author deletes, everywhere:** a Parent can't take down a hurtful
  message in a family room.
