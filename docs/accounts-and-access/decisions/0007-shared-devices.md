# 0007: Shared devices get a short session; household devices come later

On a shared device each member signs in themselves and picks "This is a shared
device" for a short session. A device signed in as the household comes later.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

A kitchen tablet or a shared laptop is common in a family. Permissions
narrowed for one signed-in device are decided as later, with the Kitchen
screen ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).

## Decision

- Each member signs in as themselves on any device.
- The sign-in page offers **This is a shared device**; it gives the short
  session lifetime of [0008](0008-session-lifetimes.md).
- A device signed in as the household, rather than a member, is left to the
  later Kitchen screen and its per-device permissions.

## Reasons

- Covers the shared laptop now without a new kind of account.
- Keeps the household device with the module that needs it.

## Alternatives rejected

- **A household device account now:** a new account kind with its own
  permissions, before the Kitchen screen that needs it.
- **Nothing for shared devices:** a member's session would stay open for
  weeks on a shared laptop.
