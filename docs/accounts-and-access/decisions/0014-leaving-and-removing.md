# 0014: A Parent may leave; shared items outlive a removed member

A Parent may delete their own account; a Child is removed by a Parent or an
admin. A removed member's private items go; what they shared stays.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

In not-unreachable only the admin removes a user, keeping or deleting their
files ([account options research](../research/not-unreachable-account-options.md#what-the-admin-can-do-to-other-users)).
In a family hub other members go on using the lists, tasks and chats a member
shared.

## Decision

- A **Parent** may delete their own account, except the last admin
  ([0010](0010-several-admins.md)). A **Child** can't; a Parent or an admin
  removes them ([0012](0012-parent-manages-child.md)). An admin removes a
  Parent.
- On removal, the member's **private items** are deleted, with their private
  files.
- **Shared items**, chat messages with the files shared in them, and history
  (who ticked or did what) stay, shown under the member's display name marked
  **removed**.
- Removal also ends the member's sessions, sign-in methods, invitations and
  set-up links.

## Reasons

- An adult leaving the hub is normal.
- Deleting shared lists, tasks or a chat history would break what the family
  still uses.

## Alternatives rejected

- **Only an admin removes accounts:** an adult can't leave on their own.
- **Removing a member deletes everything they made:** holes in shared lists
  and chats.
