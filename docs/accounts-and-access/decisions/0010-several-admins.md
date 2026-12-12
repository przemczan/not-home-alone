# 0010: Any number of admins, never fewer than one

Any number of Parents may be marked admin; the last admin can't lose the mark
or be removed.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable has exactly one admin, reset on the host when locked out
([account options research](../research/not-unreachable-account-options.md#what-the-admin-can-do-to-other-users)).
A family often has two parents who both run the hub. Admin is a mark on a
Parent ([0009](0009-roles.md)).

## Decision

- Any number of Parents may be **admins**; an admin marks or unmarks another
  Parent.
- There is always at least one admin: the last admin can't be unmarked,
  removed, disabled or delete their own account.
- An admin can help another admin back in from the web (a set-up link or a
  new one-time password); the server command of
  [0005](0005-first-admin.md) is the last resort.

## Reasons

- Two parents can both manage the hub and recover each other.
- An explicit mark keeps an adult flatmate or grandparent from being admin by
  default.

## Alternatives rejected

- **One admin, as not-unreachable:** the other parent depends on them.
- **Every Parent automatically admin:** gives full control to every adult.
