# 0016: The mobile app signs in through the system browser

The native app signs in on the web sign-in page in the system browser, then
swaps a one-time code for its bearer token.

- **Status:** Amended by [0026](0026-phone-google-account-sign-in.md) and by
  [mobile-app 0023](../../mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md),
  2026-12-16. Agreed
  2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

A native app carries its session as a bearer token
([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)),
which covers transport only. SSO providers block sign-in inside an embedded web
view, and the app is out of scope now but must stay possible.

## Decision

- The app opens the **system browser** (not an embedded web view) on the same
  sign-in page; any sign-in method ([0001](0001-sign-in-methods.md)) runs there.
- The app starts sign-in with its own **PKCE** pair. On success the server
  sends the app a **one-time code** through the app's link: a link on the
  app's own private-use scheme (RFC 8252 §7.1), which opens the app from any
  family's server with no domain to verify
  ([mobile-app 0023](../../mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md)).
  It first was a verified https App Link on the publisher's domain, which
  never verified.
- The code is single use, lives about 60 seconds and is bound to the app's
  PKCE pair; the app swaps it, with the verifier, for its bearer token.
- The token and its session follow architecture 0007, with the own-device
  lifetime of [0008](0008-session-lifetimes.md).

## Reasons

- The standard for native apps (RFC 8252); every sign-in method works as on
  the web.
- PKCE stops another app from using the code: one that registers the same
  scheme and catches it can't swap it without the verifier, which never leaves
  the app (RFC 8252 §8.1).

## Alternatives rejected

- **An embedded web view:** providers block it, and the app could read the
  password.
- **Scanning a QR code from a signed-in browser:** needs a second device.
