# 0014: A public meta endpoint, Deprecation and Sunset headers, and 410 Gone

A mobile app learns which API versions a server speaks from a public
`GET /api/meta`, is warned by `Deprecation` and `Sunset` headers, and gets
`410 Gone` from a retired version.

- **Status:** agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

An old version is kept at least 12 months after the next one
([0013](0013-api-version-lifetime.md)). An app built in another repository
may be older or newer than the server it talks to, and the server can't know
which app versions exist.

## Decision

- **`GET /api/meta`:** unversioned and public (no sign-in). It answers only
  the API versions the server speaks, each with its earliest retirement date
  once the next version exists, and the server's release. Nothing else about
  the instance.
- **At start**, the app calls it before signing in: if it speaks none of the
  server's versions, it tells the member to update the app, or to ask the
  admin to update the server when the server is the older one.
- **Headers:** once the next version exists, every response of the old one
  carries `Deprecation` (RFC 9745) with the date of the release that added
  the next version, and `Sunset` (RFC 8594) with the old version's earliest
  retirement date ([0013](0013-api-version-lifetime.md)), so the app can warn
  ahead.
- **Retired version:** every route of it answers `410 Gone` as
  `application/problem+json` with type `api-version-retired`, which the app
  shows as "update the app".

> Keep GET /api/meta public (no sign-in), so the app can check before a
> session exists. It should show only the API versions and the release,
> nothing else about the instance. (the answerer)

## Reasons

- The meta endpoint lets the app explain the problem before any call fails,
  in either direction.
- Public, because the app checks before a session exists; it shows only
  versions and the release, so it reveals nothing about the family.
- The headers are standard, so any client or proxy can read them.
- `410` covers an app that never checked.

## Alternatives rejected

- **Only the meta endpoint, or only headers and `410`:** each misses a case:
  no early warning, or no answer before the first failure.
- **A minimum app version per platform, published by the server:** the server
  can't know the versions of an app built in another repository.
