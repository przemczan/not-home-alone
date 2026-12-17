# 0006: Members without email sign in with a username, reset by a parent

A member without email signs in with a username and password, or a passkey;
a Parent or admin resets it in person. Email is optional for every member.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad). The "no email" part is superseded by [architecture 0020](../../architecture/decisions/0020-email.md), 2026-12-16.

## Context

A child account without email, with a password reset through a parent, is
decided ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
not-unreachable already allows a user without email and sends no email codes
([account options research](../research/not-unreachable-account-options.md#account-options)).

## Decision

- **Email is optional** for every member.
- A member without email signs in with their **username and password**, and
  may add a passkey ([0003](0003-second-factor-and-passkeys.md)).
- **Reset:** a Parent (for a Child) or an admin either sets a new one-time
  password, which the member must change at their next sign-in, or makes a
  one-time **set-up link** ([0004](0004-joining.md)). Either is handed over in
  person.
- No self-service password reset. ~~No email codes.~~ Superseded by
  [architecture 0020](../../architecture/decisions/0020-email.md): email is
  possible once an admin sets a mail server, but it is never a way to reset a
  password.

## Reasons

- Works on any device and needs no mail server.
- A parent is at hand for a young child; a reset by email would go to the
  parent anyway.

## Alternatives rejected

- **A PIN on devices a parent marked trusted:** a second, weaker credential
  tied to devices.
- **Only through a family OIDC server:** asks every family to run one.
