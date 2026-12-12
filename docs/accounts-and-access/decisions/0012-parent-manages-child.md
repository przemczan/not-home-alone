# 0012: A Parent manages a Child's account but never reads private items

A Parent may run a Child's account: profile, permissions, sign-ins and
sessions. Nobody reads a Child's private items. Only admins manage Parents.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable's admin can disable a user, unlink a sign-in and send a
re-link link, but can't edit a profile or end one session
([account options research](../research/not-unreachable-account-options.md#what-the-admin-can-do-to-other-users)).
A family wants parents to run their children's accounts.

## Decision

- Any Parent may, for any Child:
  - edit the profile ([0013](0013-profile-and-avatar.md));
  - set the module permissions ([0011](0011-permissions-and-item-ownership.md));
  - reset the password or make a set-up link ([0006](0006-members-without-email.md));
  - unlink sign-ins;
  - end one session or all;
  - disable and enable the account (disabling ends every session);
  - add and remove the Child ([0004](0004-joining.md), [0014](0014-leaving-and-removing.md)).
- Nobody, Parent or admin, reads a Child's private items.
- Only an admin does the same to a Parent.

## Reasons

- Parents need to run a young child's account without an admin.
- Private means private; reading a child's chats is a family rule, not an app
  feature.

## Alternatives rejected

- **Also reading the Child's private items:** private items would not be
  private for a Child.
- **Only admins manage any account:** a Parent who isn't admin couldn't help
  their own child.
