# 0001: Lists are shared unless their owner makes one private

A list belongs to the family unless its owner makes it private. The owner may
share a private list later, but a shared list stays shared. Lists aren't
shared with chosen members.

- **Status:** agreed, 2026-12-12, in [Grilling: shopping list details](/tasks/0d01de6c-e94e-4e57-b3a0-ec3717d1b8af).

## Context

Product [0006](../../product/decisions/0006-shopping-list-scope.md) has
several named lists, each belonging to the family, as on familyhub.pl, which
has no private lists ([research](../../product/research/familyhub-shopping-list.md#sharing-and-who-sees-what)).
Every item has an owner and is private or shared, and access lists on every
item were rejected
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Whether a module shares with chosen members is its own to decide
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).

## Decision

This narrows product 0006: lists belong to the family unless their owner
makes one private.

- **Shared list:** the default. Every member with view on the shopping list
  sees it, and every member with edit changes it.
- **Private list:** a member may make a list they own private. Private means
  what [accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)
  says: only the owner sees it, never a Parent or an admin. Its items are
  private with it.
- **Changing it later:** the owner may share a private list. A shared list
  stays shared, so items other members added never vanish from them.
- **No sharing with chosen members.**

> Write it as a narrowing of product 0006 (lists belong to the family unless
> their owner makes one private), and link accounts 0011 for what private
> means. (the answerer)

## Reasons

- A private list covers gifts and personal errands, at almost no cost, since
  private items already exist.
- Sharing one way only means no member loses sight of items they added.
- Choosing members per list is the access list accounts 0011 rejected: a
  sharing screen a family rarely needs.

## Alternatives rejected

- **Family lists only, as familyhub.pl:** no place for a gift list.
- **Shared, private, or shared with chosen members:** a sharing screen on
  every list.
- **The owner switches either way at any time:** making a shared list private
  would hide items other members added.
- **Visibility fixed when the list is made:** a private list could never be
  handed to the family.
