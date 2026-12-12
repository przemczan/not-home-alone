# Installation

How NotHomeAlone is installed, upgraded, backed up and removed on a home
server: a signed install script with a helper service, or one container image.

- [spec.md](spec.md): supported systems, install methods, outside access, the first admin and the server commands.
- [install-script.md](install-script.md): the install script step by step, its paths and units, upgrade and uninstall.
- [updates-and-backups.md](updates-and-backups.md): the helper service and its privilege boundary, updates and rollback, backups and restore.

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

## Research

- [research/not-unreachable-install.md](research/not-unreachable-install.md): not-unreachable's install script step by step, from preflight to uninstall, marked for NotHomeAlone.
- [research/not-unreachable-helpers.md](research/not-unreachable-helpers.md): not-unreachable's mount, folder and update helpers and backup unit, how each is triggered and its privilege boundary, marked for NotHomeAlone.
- [research/the-office-compose-install.md](research/the-office-compose-install.md): the-office's Docker Compose install, set against not-unreachable's script.
- [research/raspberry-pi-os-release.md](research/raspberry-pi-os-release.md): what 64-bit and 32-bit Raspberry Pi OS report in `/etc/os-release`, and the preflight rule that accepts only 64-bit.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): what the install runs.
- [architecture 0015](../architecture/decisions/0015-openapi-file-published.md): each release also carries its OpenAPI files, listed in `SHA256SUMS`.
- [architecture 0013](../architecture/decisions/0013-api-version-lifetime.md): release notes name a retired API version.
- Reference: not-unreachable's `docs/install.md` and `docs/design/deployment.md`; the-office's `README.md` (direct and Compose installs).

## Open questions

- What do the Settings screens for updates and backups show: an available update and its progress, "update by pulling the image" in the container, the last backup, the backup target and its failures? (Grilling, with [design-system](../design-system/README.md))
- Is the admin told when a daily backup or its copy off the server fails? Alerts are sent as notifications to admins ([notifications 0001](../notifications/decisions/0001-notifications-domain.md)). (Grilling)
- Is the admin told when the data volume's free space nears the reserve under which uploads are refused ([chat 0003](../chat/decisions/0003-file-size-and-free-space-reserve.md))? Asked from [chat](../chat/README.md#open-questions), for the installation leftovers Grilling. Alerts are sent as notifications to admins ([notifications 0001](../notifications/decisions/0001-notifications-domain.md)). (Grilling)
- Where is the container image published, is it signed like the tarballs ([0013](decisions/0013-release-signing.md)), and how often does the app check for a new release? (Grilling)
- How does `restore` stop and start the app in the container, where stopping the app stops the container ([0009](decisions/0009-restore-command.md))? (Task)
- What does the Tailscale guide cover, and does it fit the PWA's HTTPS need with Tailscale's own certificates ([0010](decisions/0010-outside-access.md))? (Task)
