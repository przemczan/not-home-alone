# 0018: The container image on GitHub Container Registry, followed by its major tag

The image is published to `ghcr.io/<owner>/nothomealone` by the release
workflow. The Compose file follows the major tag, so pulling brings every
release up to the next major.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

One image per release, for `linux/amd64` and `linux/arm64`, updated with
`docker compose pull` and `docker compose up -d`
([0002](0002-install-methods.md)). Releases are GitHub Releases
([0013](0013-release-signing.md)). the-office publishes its image to GHCR
([Compose research](../research/the-office-compose-install.md)).

## Decision

- **Registry:** GitHub Container Registry, `ghcr.io/<owner>/nothomealone`,
  public, beside the GitHub Release. The same release workflow builds and
  pushes it.
- **Tags:** `X.Y.Z`, `X.Y`, `X` and `latest` on each release.
- **The Compose file** shipped in each release uses the major tag (such as
  `:1`), so `docker compose pull` brings every update within that major and
  never the next one.
- **A new major:** its release notes say how to move up, such as by changing
  the tag in the Compose file.

## Reasons

- The image sits in the same place and account as the tarballs and their
  signature, with no other service to run or trust.
- Docker Hub limits anonymous pulls.
- The major tag keeps 0002's two-command update, and a breaking change never
  arrives by a plain pull.

## Alternatives rejected

- **Docker Hub:** another account, and its pull limits.
- **The Compose file pinned to the exact version:** every update would mean
  editing the file, breaking 0002's update by pulling.
- **`latest` in the Compose file:** a pull could bring a new major unasked.
