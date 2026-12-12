# 0001: Every member may sign in with SSO, a password or a passkey

Every member, whatever their role, may sign in through a linked SSO sign-in,
a username and password, or a passkey, and keeps at least one of them.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable gives a password only to its admin; users sign in only through
an SSO provider ([sign-in research](../research/not-unreachable-sign-in.md#sign-in-providers)).
A child without email signing in with a username and password is already
decided ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)),
and a grandparent or flatmate may have no Google account either.

## Decision

- A member may have any of three **sign-in methods**: a linked SSO sign-in
  ([0002](0002-sso-providers.md)), a username and password, a passkey
  ([0003](0003-second-factor-and-passkeys.md)).
- The same rule holds for every role. Adults will usually use SSO, children a
  password or a passkey, but nothing enforces it.
- A member may have several sign-in methods and must keep at least one: the
  last one can't be removed.
- Passwords follow not-unreachable's rules: at least 12 characters, checked
  against a breached-password list, hashed with argon2id, with its sign-in
  rate limits and enumeration-safe answers.

## Reasons

- One rule for all roles is simpler than a role-based exception, and lets in
  anyone without an SSO account.
- not-unreachable's password handling is proven and carries over as it is.
- The last-method rule keeps a member from locking themselves out.

## Alternatives rejected

- **SSO only, passwords for children only:** an adult without a provider
  account has no way in.
- **SSO for everyone, children through a family OIDC server:** asks every
  family to run an identity server.
