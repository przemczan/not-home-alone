# 0015: The OpenAPI file is attached to each release and served by the instance

Each GitHub Release carries the OpenAPI file of every live API version, listed
in its signed `SHA256SUMS`, and each server serves it publicly at
`/api/v<n>/openapi.json`.

- **Status:** agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

The OpenAPI file is generated from the route table and committed in
`packages/contracts`, checked against it
([0006](0006-api-shape-and-versioning.md)). A mobile app may be built in
another repository. Releases are signed through `SHA256SUMS`
([installation 0013](../../installation/decisions/0013-release-signing.md)).

## Decision

- **Release asset:** each GitHub Release attaches one `openapi-v<n>.json` per
  live API version, and `SHA256SUMS` lists them, so they are signed with the
  release.
- **Served:** each server serves the file of every version it speaks at
  `/api/v<n>/openapi.json`, such as `/api/v1/openapi.json`. It is public (no
  sign-in).
- **One source:** both are the committed file from `packages/contracts`,
  never generated again at release or at runtime.
- **Which versions:** every version that isn't retired, deprecated ones
  too, as the server still serves them.

> /api/v1/openapi.json is public too. It holds no secrets and a developer
> needs it before signing in. (the answerer)

## Reasons

- The release asset is a stable, signed file an app build can pin to.
- The served file tells a developer exactly what a given server speaks.
- Public, because the file holds no secrets and a developer needs it before
  signing in.

## Alternatives rejected

- **Only the release asset:** a developer can't see what an older server
  speaks.
- **Only served by the instance:** an app build would depend on a running
  server.
- **Only the committed file in the repository:** not tied to a release, and
  not signed.
