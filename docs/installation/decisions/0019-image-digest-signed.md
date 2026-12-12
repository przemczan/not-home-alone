# 0019: The image is signed through its digest in the signed `SHA256SUMS`

Each release carries `image-digest.txt` with the image's digest, listed in the
ed25519-signed `SHA256SUMS`. An admin who verifies can pin that digest, and
Docker then refuses any other content.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

Tarballs are trusted through `SHA256SUMS` and its ed25519 signature, made by
a key behind the maintainer's approval
([0013](0013-release-signing.md)). The image is on GHCR, and the Compose file
follows its major tag ([0018](0018-container-image-on-ghcr.md)). Docker checks
content against a digest it is given, but doesn't check signatures.

## Decision

- **`image-digest.txt`** in each release holds the sha256 digest of the
  multi-architecture image index, such as
  `ghcr.io/<owner>/nothomealone@sha256:…`. It is listed in `SHA256SUMS`, so
  the same ed25519 signature covers it. There is no second key or tool.
- **Verifying is optional:** the docs show how to check the signature and
  digest, then pin `image: …@sha256:…` in the Compose file. Docker then pulls
  only that content.
- **The shipped Compose file keeps the major tag,** so `docker compose pull`
  still updates ([0002](0002-install-methods.md)). The docs say that a pinned
  file is updated by editing the digest to the new release's.
- **Provenance:** the workflow also adds a GitHub build-provenance
  attestation, which `gh attestation verify` checks.

> Pinning the digest is an optional step for admins who verify. The shipped
> Compose file keeps the :1 tag so that `docker compose pull` still updates,
> as 0002 requires. The docs must say that a pinned file is updated by
> editing the digest. (the answerer)

## Reasons

- It reuses 0013's keys, rotation and approval step.
- Docker itself enforces a pinned digest. A signature only protects an admin
  who runs a tool to check it.

## Alternatives rejected

- **cosign keyless (Sigstore):** another tool for the admin, and a second
  trust root beside 0013's keys.
- **cosign with a key of our own:** a second key to keep, rotate and lose.
- **Not signed:** a tampered registry would reach every container install.
