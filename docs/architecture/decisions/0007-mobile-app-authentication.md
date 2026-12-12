# 0007: One server-side session, carried as a cookie or a bearer token

The web app and the mobile app sign in to the same server-side sessions. A
browser carries its session in an HttpOnly cookie, and a native app sends a
bearer token. This ADR covers transport only.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

not-unreachable has cookie-only sessions with origin checks
([sign-in research](../../accounts-and-access/research/not-unreachable-sign-in.md)).
the-office authorises its WebSocket with the signed-in device's cookie
([the-office-code-architecture.md](../research/the-office-code-architecture.md#trade-offs-for-a-family-hub--carry-over-adapt-catch-up)).
A native app has no browser cookie jar and no Origin. How members sign in
(providers, passwords, child accounts) belongs to
[accounts-and-access](../../accounts-and-access/README.md), not here.

## Decision

- **One session model:** every sign-in creates a server-side session for a
  signed-in device, listed in the member's device list and revocable there.
- **Browsers:** the session is an HttpOnly, Secure, SameSite cookie, with
  origin checks on requests that change data.
- **Native apps:** the session is a random bearer token, sent in the
  `Authorization: Bearer` header and kept in the device's secure storage
  (Keychain, Keystore).
- **Stored as a hash:** the server keeps only a hash of each bearer token.
- **Live updates socket:** the upgrade request to `/api/v1/events` is
  authorised the same way: the cookie with an Origin check from browsers, the
  `Authorization` header from native apps.
- **Never in the URL:** the server never accepts a token in the query string,
  for HTTP or the socket.

## Reasons

- One revocation path: ending a session from the device list signs out a lost
  phone or a browser alike.
- A bearer header avoids cookie jars, CSRF and Origin rules on native.
- A hash means a leaked database doesn't leak usable tokens.
- Tokens in URLs end up in logs and proxies.

## Alternatives rejected

- **Cookie sessions only, the mobile app keeping a cookie jar:** fragile on
  native, and Origin checks don't fit an app.
- **Short-lived JWTs with refresh tokens:** a second token model, and harder
  to revoke a lost phone at once.
