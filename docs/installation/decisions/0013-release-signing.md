# 0013: Releases signed with ed25519, an active key on GitHub and a backup offline

Each release's `SHA256SUMS` is signed with ed25519, as in not-unreachable. The
user, as maintainer, approves each signing run and keeps the backup key offline.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable's one-liner and update helper refuse a release whose
`SHA256SUMS.sig` doesn't verify against keys the installed release pins; it
keeps an active and an offline backup key, with rules for rotation and loss
([install research](../research/not-unreachable-install.md#signed-releases);
its `docs/design/deployment.md`, "Release signing").

## Decision

- **Scheme:** not-unreachable's: `SHA256SUMS` lists every tarball and the
  one-liner; `SHA256SUMS.sig` holds 1–4 `ed25519 <key id> <signature>` lines;
  verification fails closed.
- **Active key:** a secret of a `release-signing` GitHub environment that
  allows `main` only and needs the maintainer's (the user's) approval for each
  run.
- **Backup key:** never on GitHub; kept offline by the user, in a password
  manager and on removable media.
- **Pinned:** both public keys ship in every release and inline in the
  one-liner; rotation and loss follow not-unreachable's rules.

## Reasons

- A proven scheme with rotation and loss handled, and no extra tool on the
  host: `openssl` before install, Node's `crypto` after.
- A tampered GitHub Release can't reach a server without a signing key.

## Alternatives rejected

- **One key in GitHub secrets, no backup:** a lost key strands every server.
- **Sigstore keyless signing:** more tools and network access on a root path.
