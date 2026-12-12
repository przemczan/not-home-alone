# 0004: The install script: not-unreachable's, without SMB and shared folders

The install script carries over not-unreachable's signed one-liner, preflight,
hardened service and layout, drops what served SMB and shared folders, and
asks for the public address and the default language.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable's script, step by step and marked carry over, adapt or drop,
is in the [install research](../research/not-unreachable-install.md).
NotHomeAlone has no SMB mounts or shared folders, stores uploaded files
([architecture 0008](../../architecture/decisions/0008-file-storage.md)), and
has a default language set at install
([product 0003](../../product/decisions/0003-ui-languages.md)).

## Decision

- **Two scripts:** a signed one-liner that downloads and verifies a release
  ([0013](0013-release-signing.md)), then runs the tarball's installer, which
  installs, upgrades and uninstalls but downloads nothing.
- **Preflight:** root, a supported system ([0001](0001-supported-systems.md)),
  systemd 252+, glibc, the tarball's architecture, and free disk space.
- **Service user:** `nothomealone`, a system user whose ID systemd picks; no
  UID is asked.
- **Paths:** releases in `/opt/nothomealone/<version>/` with a `current`
  symlink; settings in `/etc/nothomealone/config.env`; the one secret in
  `/etc/nothomealone/credentials/secret.key`; data in
  `/var/lib/nothomealone/{db,files,backups,updates}/`.
- **Service:** a hardened unit listening on `127.0.0.1`, with the
  `systemd-analyze security` exposure gate; the install audits the layout at
  the end.
- **Asks on a first install:** the public address and the default language
  (Polski or English); `--public-origin` and `--language pl|en` give them with
  `--yes`.
- **Ends** by printing the set-up link ([0011](0011-admin-commands.md)).
- Backups are scheduled as [0007](0007-backups.md) says.

## Reasons

- Every carried-over check guards a fact the app relies on, and is proven.
- A fixed, asked-for UID served folders shared into containers, which
  NotHomeAlone doesn't have.
- Product 0003 needs the default language at install.
- Uploaded files make the data folder grow, so free space is checked.

## Alternatives rejected

- **Keep the fixed, asked-for UID:** one more question with nothing to serve.
