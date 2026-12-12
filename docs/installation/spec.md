# Installation spec

NotHomeAlone is self-hosted and installs with a script and a helper service,
like not-unreachable's. This page holds only what is known so far; the open
questions are in the [README](README.md#open-questions).

## What is known

- It runs on the family's own server (self-hosted).
- It installs with an install script similar to not-unreachable's.
- It comes with a helper service similar to not-unreachable's.
- For orientation, not-unreachable today installs with one command that
  downloads the latest release, checks it against the release's signed
  `SHA256SUMS` and installs it as a hardened systemd service behind a TLS
  reverse proxy; the same command upgrades it (its `README.md` and
  `docs/install.md`). Its helpers, each started by its own systemd
  unit, are a mount helper (SMB), a folder helper and an update helper (its
  `docs/design/deployment.md`).
