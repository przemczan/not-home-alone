# 0007: Tasks are shared unless their owner makes one private

A task is shared by default. A private task is its owner's own to-do: never
given to anyone else, without points. No sharing with chosen members.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

Every item is private or shared
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)),
and a module states whether it shares with chosen members
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
Shopping lists are shared unless their owner makes one private, and a shared
list stays shared
([shopping-list 0001](../../shopping-list/decisions/0001-private-lists.md)).

## Decision

This follows accounts 0011, narrowed for tasks as shopping list 0001 does:

- **Shared task:** the default. Every member with view on tasks sees it.
- **Private task:** its owner may make a task private. Only they see it,
  never a Parent or an admin. It is their own to-do: it is **never given to
  anyone else** and has **no points**.
- **Changing it later:** the owner may share a private task. A shared task
  stays shared, so a task given to someone never disappears from them.
- **No sharing with chosen members.**

> Use the same one-way rule as shopping list 0001: the owner may share a
> private task later, but a shared task stays shared. That way a task given
> to someone never disappears from them. (the answerer)

## Reasons

- Honours accounts 0011's private items for personal to-dos.
- No points on a private task, as no Parent may see it to approve it.
- The one-way rule matches the shopping list and keeps given tasks in place.

## Alternatives rejected

- **Shared only, no private tasks:** a member can't keep their own to-do.
- **Also sharing with chosen members:** a sharing screen a family's chore
  list doesn't need.
