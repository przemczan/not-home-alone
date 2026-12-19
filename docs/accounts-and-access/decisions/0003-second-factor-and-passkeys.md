# 0003: A second factor for admins, passkeys for every member

Admins must have a second factor; any other member may add one, and any member
may add a passkey that signs them in on its own.

- **Status:** Amended by [0028](0028-demo-mode.md), 2026-12-19: in demo mode no admin needs a second factor. Agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

In not-unreachable only the admin has second factors (authenticator app or
passkey, with 10 recovery codes) and a passwordless passkey sign-in
([account options research](../research/not-unreachable-account-options.md#account-options)).
In NotHomeAlone an admin can change every member and setting
([0009](0009-roles.md)), and a passkey (a fingerprint or device PIN) is an easy
sign-in for a child or a shared tablet.

## Decision

- An **admin** must have a second factor: an authenticator app (TOTP) or a
  passkey, plus 10 single-use recovery codes. A member marked admin enrols it
  before their admin session is active; the last factor can't be removed.
- Any other member **may** add a second factor; it then applies to their
  password and SSO sign-ins alike.
- Any member may add a **passkey** as a passwordless sign-in method
  ([0001](0001-sign-in-methods.md)).
- A passkey sign-in always requires **user verification** (fingerprint, face
  or device PIN), so it counts as two factors and meets the admin's
  second-factor rule on its own.
- For a member who isn't an admin, a passkey is a sign-in method only. It
  counts as a second factor only for admins, or once the member has an
  authenticator app.
- The Android app uses the same passkeys natively, through Credential
  Manager, on a server with a public https domain
  ([mobile-app 0025](../../mobile-app/decisions/0025-native-passkeys-on-android.md)).
- Exception: on a server in demo mode no admin needs a second factor
  ([0028](0028-demo-mode.md)).

## Reasons

- An admin's account reaches every member and setting, so it is worth a second
  factor.
- A verified passkey is both the safest and the simplest sign-in, which suits
  children and shared devices.

## Alternatives rejected

- **Second factors and passkeys for admins only:** withholds the easiest
  sign-in from children.
- **A second factor required for every adult:** a burden a family hub doesn't
  need; members reach only what their role allows.
