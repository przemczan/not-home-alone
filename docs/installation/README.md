# Installation

How NotHomeAlone is installed, upgraded, backed up and removed on a home
server: a signed install script with a helper service, or one container image.

- [spec.md](spec.md): supported systems, install methods and the image, outside access, the first admin and the server commands.
- [install-script.md](install-script.md): the install script step by step, its paths and units, upgrade and uninstall.
- [updates-and-backups.md](updates-and-backups.md): the helper service and its privilege boundary, updates and rollback, the release check, backups and restore, the Settings screens and alerts to admins.
- [git-mode.md](git-mode.md): a test instance that builds the head of a branch, switched in Settings › Updates, on the server, with `sudo nothomealone update`; its trust boundary and its limits.
- [release-signing.md](release-signing.md): the maintainer's guide to the signing keys, the `release-signing` environment, cutting and checking a release of both apps, and rotating or losing a key.

## Decisions

- [0001-supported-systems.md](decisions/0001-supported-systems.md): not-unreachable's systems plus 64-bit Raspberry Pi OS, x86-64 and arm64 only.
- [0002-install-methods.md](decisions/0002-install-methods.md): an install script with systemd first, and one container image beside it.
- [0003-bundled-node.md](decisions/0003-bundled-node.md): each release ships its own Node 24; the system's Node is never touched.
- [0004-install-script.md](decisions/0004-install-script.md): the install script, not-unreachable's without SMB and shared folders.
- [0005-helper-service.md](decisions/0005-helper-service.md): the helper service only updates from Settings, on by default.
- [0006-update-rollback-with-files.md](decisions/0006-update-rollback-with-files.md): an update backs up files too, and stored files are write-once.
- [0007-backups.md](decisions/0007-backups.md): one backup command, run daily by the app, with an optional copy off the server.
- [0008-secret-key-in-archives.md](decisions/0008-secret-key-in-archives.md): the secret key is inside every backup archive.
- [0009-restore-command.md](decisions/0009-restore-command.md): one command restores a snapshot or an archive.
- [0010-outside-access.md](decisions/0010-outside-access.md): Caddy on request for a family with a domain, Tailscale for one without.
- [0011-admin-commands.md](decisions/0011-admin-commands.md): `setup-link` for the first admin, `reset-admin` for a locked-out one.
- [0012-upgrade-and-uninstall.md](decisions/0012-upgrade-and-uninstall.md): upgrade with the same command or from Settings; uninstall keeps the data.
- [0013-release-signing.md](decisions/0013-release-signing.md): releases signed with ed25519, an active key on GitHub and a backup offline.
- [0014-updates-screen.md](decisions/0014-updates-screen.md): Settings › Updates shows the release, the check and each step of an install.
- [0015-backups-screen.md](decisions/0015-backups-screen.md): Settings › Backups shows each kind of backup, free space and failures; no restore button.
- [0016-backup-alerts.md](decisions/0016-backup-alerts.md): a failed daily backup or copy alerts admins once a day, until one works.
- [0017-free-space-alert.md](decisions/0017-free-space-alert.md): free space alerts at twice the upload reserve and again at the reserve.
- [0018-container-image-on-ghcr.md](decisions/0018-container-image-on-ghcr.md): the image on GHCR; the Compose file follows its major tag.
- [0019-image-digest-signed.md](decisions/0019-image-digest-signed.md): the image is signed through its digest in the signed `SHA256SUMS`.
- [0020-release-check.md](decisions/0020-release-check.md): the app checks for a new release every 6 hours, as not-unreachable.
- [0021-restore-in-the-container.md](decisions/0021-restore-in-the-container.md): in the container, restore runs in a one-off container while the app is stopped.
- [0022-tailscale-guide.md](decisions/0022-tailscale-guide.md): the Tailscale guide uses `tailscale serve` with Tailscale's own certificate.
- [0023-bundled-ffmpeg.md](decisions/0023-bundled-ffmpeg.md): each release also ships a minimal ffmpeg, built from pinned source.
- [0024-smtp-settings.md](decisions/0024-smtp-settings.md): SMTP is set in Admin Settings › Email, with the password sealed in the database.
- [0025-one-release-for-both-apps.md](decisions/0025-one-release-for-both-apps.md): one manual release, tagged `web-<w>_mobile-<m>`, carries both apps' signed files; each app has its own version from its own folders' commits.
- [0026-beta-releases.md](decisions/0026-beta-releases.md): Release's beta toggle publishes a beta of the server and web app from main's HEAD, and of the Android app when it changed, as a pre-release that never becomes the latest; a beta, or the release after one, waits for approval in release-approval; servers offer betas only with Include beta versions on.
- [0027-git-mode-test-instances.md](decisions/0027-git-mode-test-instances.md): a test instance can follow one branch, building it on the server in two hardened units; a compromised app can at most build and install that branch's head, and push access to it amounts to root.
- [0028-backup-retention.md](decisions/0028-backup-retention.md): an admin sets how many backups of each kind are kept, from 1 to 30; the next backup applies it.

## Research

- [research/not-unreachable-install.md](research/not-unreachable-install.md): not-unreachable's install script step by step, from preflight to uninstall, marked for NotHomeAlone.
- [research/not-unreachable-helpers.md](research/not-unreachable-helpers.md): not-unreachable's mount, folder and update helpers and backup unit, how each is triggered and its privilege boundary, marked for NotHomeAlone.
- [research/the-office-compose-install.md](research/the-office-compose-install.md): the-office's Docker Compose install, set against not-unreachable's script.
- [research/raspberry-pi-os-release.md](research/raspberry-pi-os-release.md): what 64-bit and 32-bit Raspberry Pi OS report in `/etc/os-release`, and the preflight rule that accepts only 64-bit.

## Links

- [Docs index](../README.md)
- [Guides](../guides/README.md): the step-by-step guides for a family, from installing to backups and outside access.
- [architecture](../architecture/README.md): what the install runs.
- [architecture 0015](../architecture/decisions/0015-openapi-file-published.md): each release also carries its OpenAPI files, listed in `SHA256SUMS`.
- [architecture 0013](../architecture/decisions/0013-api-version-lifetime.md): release notes name a retired API version.
- Reference: not-unreachable's `docs/install.md` and `docs/design/deployment.md`; the-office's `README.md` (direct and Compose installs).

## Open questions

None.
