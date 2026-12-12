# 0001: Direct messages and private rooms, seen only by their members

Besides "General" and family rooms, chat has direct messages between two
members and private rooms with chosen members. Only their members see them,
never a Parent or an admin.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

"General" and named rooms are decided
([product 0008](../../product/decisions/0008-chat-scope.md)). familyhub.pl
shows every room to every member, with no direct messages
([research](../../product/research/familyhub-chat.md#sharing-and-who-sees-what)).
Access lists on every item were rejected, and a module states whether it
shares with chosen members
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md),
[modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
Nobody reads a Child's private items, and reading a child's chats is "a family
rule, not an app feature"
([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).

## Decision

**Kinds of conversation**

- **General** and **family rooms:** seen by every member with view on chat.
- **Direct message:** exactly two members. It can't be renamed or joined.
- **Private room:** a named room with chosen members, seen only by them.
- A direct message or private room is never seen by a member outside it,
  Parent or admin, a Child's included.

**Running a private room**

- Any member with edit on chat creates one and picks its members.
- Any member of it adds others; each member may leave.
- Its creator renames and deletes it.
- When the last member leaves, it is deleted.

**Removed members and permission none**

- A removed member leaves every private room; their messages stay under their
  name marked removed
  ([accounts 0014](../../accounts-and-access/decisions/0014-leaving-and-removing.md),
  [modules 0012](../../modules/decisions/0012-removed-member-handler.md)).
- A direct message with a removed member stays readable for the other member
  but takes no new messages.
- A member whose chat permission drops to none keeps their memberships but
  sees nothing until it is restored
  ([modules 0009](../../modules/decisions/0009-none-hides-the-module.md)).

> Consistent with accounts 0011/0012: membership per conversation, not
> per-item access lists. (the answerer)

> Spell out in the spec how this meets modules 0012 and accounts 0014: a
> removed member leaves every private room, and their messages stay under
> their name marked removed; a direct message with a removed member stays
> readable for the other member but can't take new messages. A member whose
> chat permission drops to none keeps their membership but sees nothing until
> it is restored. (the answerer)

## Reasons

- Family members talk one to one (a parent with a teenager, two parents
  planning a gift), and a surprise party needs a room without its guest of
  honour.
- Membership is per conversation, not the per-item access list accounts 0011
  rejected.
- Small and flat, like a family group chat. Parents and admins can't see a
  private room, so they don't run it.

## Alternatives rejected

- **Direct messages only, every room family-wide:** no room for a group
  without one member.
- **Neither, as familyhub.pl:** every word reaches the whole family.
- **Only the creator adds or removes members:** a room stalls when its creator
  is away.
- **A Parent or an admin may delete a private room they aren't in:** they
  would act on something they can't see.
