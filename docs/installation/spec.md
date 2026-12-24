# Installation spec

How NotHomeAlone is installed and reached on a family's server: supported
systems, the two install methods, outside access, the first admin and the
server commands. The script's steps and the updates and backups have pages of their own.

- [install-script.md](install-script.md): the install script step by step,
  its paths and units, upgrade and uninstall.
- [updates-and-backups.md](updates-and-backups.md): the helper service,
  updating from Settings and rollback, backups and restore.

## Supported systems

- Debian 12+, Ubuntu 24.04+, Fedora 40+, RHEL, AlmaLinux and Rocky 9+, and
  64-bit Raspberry Pi OS ([0001](decisions/0001-supported-systems.md)).
- x86-64 and arm64 only; 32-bit systems are refused, as the minimum server
  says ([architecture 0001](../architecture/decisions/0001-minimum-target-server.md)).

## Install methods

Two methods, with one data layout, one backup format and one command set
([0002](decisions/0002-install-methods.md)):

| | Install script (primary) | Container image |
|---|---|---|
| Install | `curl -fsSL …/install.sh \| sudo bash` | Compose file, `docker compose up -d` |
| Runs as | hardened systemd service | one container, one secret, one volume |
| Node | private Node 24 in the release ([0003](decisions/0003-bundled-node.md)) | inside the image |
| Update | the same command, or Settings through the helper | `docker compose pull`, `up -d`; Settings says so |
| Commands | `sudo nothomealone <command>` | `docker compose exec nothomealone nothomealone <command>` |

- **Releases:** one tarball per architecture (x64, arm64) with Node 24, a
  prebuilt better-sqlite3 and a minimal LGPL ffmpeg and ffprobe, and one
  image for `linux/amd64` and `linux/arm64`, which carries the same Node and
  ffmpeg from the tarballs ([0023](decisions/0023-bundled-ffmpeg.md)).
- **ffmpeg** is built per architecture from source pinned by sha256, in a
  Debian bullseye build container (glibc 2.31), so it needs no glibc newer
  than 2.34; `checkArchitecture` checks that. Each tarball holds
  `ffmpeg/bin/ffmpeg`, `ffmpeg/bin/ffprobe`, the LGPL 2.1 licence, zlib's
  licence and the configure line. The ffmpeg and zlib source tarballs are
  assets of each GitHub Release, listed in `SHA256SUMS`. An ffmpeg security
  release means a new NotHomeAlone release, as Node's does.
- **`FFMPEG_DIR`** is an optional absolute folder holding `ffmpeg` and
  `ffprobe`; it defaults to `<release>/ffmpeg/bin`, found from the release's
  Node. At start the server checks once that both can be run. If not, it logs
  one warning naming the folder, and video and HEIC are shared in chat as plain
  files; the server still starts
  ([chat 0014](../chat/decisions/0014-images-and-video-as-built.md)).
- **`MAP_ASSETS_DIR`** is an optional absolute folder holding the family map's
  fonts and sprites, served at `/map-assets/` without sign-in; it defaults to
  `<release>/map-assets`, found from the release's Node as `FFMPEG_DIR` is. To
  serve them from the checkout, run `pnpm map-assets`, which fills
  `apps/server/.map-assets`, and start the server with `MAP_ASSETS_DIR` set to
  that folder ([location maps](../location/maps.md#the-map-file)).
- **`LOCATION_MAP_SOURCE`** is an optional https URL of one Protomaps build in
  PMTiles, the project's or the family's own copy, which the map file is cut
  from instead of the newest build Protomaps lists
  ([location maps](../location/maps.md#the-map-file)).
- **The image** is published to `ghcr.io/<owner>/nothomealone`, tagged
  `X.Y.Z`, `X.Y`, `X` and `latest`. The shipped Compose file follows the
  major tag, so a pull never brings a new major
  ([0018](decisions/0018-container-image-on-ghcr.md)).
- **Node security releases:** the system's Node updates never reach the
  release's own Node, so a Node security release means a new NotHomeAlone
  release ([0003](decisions/0003-bundled-node.md)).
- **No updates from Settings in the container:** Settings shows "update by
  pulling the image" instead ([0002](decisions/0002-install-methods.md)).
- **Signed releases:** ed25519 over `SHA256SUMS`, fail closed
  ([0013](decisions/0013-release-signing.md)); the maintainer's keys and
  GitHub set-up are in [release-signing.md](release-signing.md). The image's digest is in
  `image-digest.txt`, listed in `SHA256SUMS`. An admin who verifies may pin
  `image: …@sha256:…` and then updates by editing the digest. A GitHub
  build-provenance attestation comes too
  ([0019](decisions/0019-image-digest-signed.md)).
- **Release check:** every 6 hours, off with `UPDATE_CHECK=false`
  ([0020](decisions/0020-release-check.md)); the Settings screens are in
  [updates and backups](updates-and-backups.md#settings--updates).
- **Outside calendars on the home network:** the server fetches them from
  public addresses only, unless `CALENDAR_HOME_NETWORK_HOSTS` lists their
  host, in `/etc/nothomealone/config.env` or the container's `.env`. It takes
  `host` or `host:port` entries, separated by commas, such as
  `nas.local,192.168.1.5:5232`, and is empty by default. A listed host may
  have a private address and use http; without a port, only 443 and 80 are
  allowed. A bad entry stops the server at start. Restart it after a change
  ([calendar 0014](../calendar/decisions/0014-outside-calendars.md)).

## Reaching it from outside the home

([0010](decisions/0010-outside-access.md))

- The app listens on `127.0.0.1` and trusts only loopback as a proxy; the web
  app needs HTTPS, so outside access always ends in real TLS.
- **With a domain:** `--with-caddy` installs Caddy from its official signed
  package repository and adds NotHomeAlone's own site file for the public
  address, with automatic certificates. It never edits other sites. Opt-in.
- **Own proxy:** without `--with-caddy` the install prints Caddy and nginx
  examples.
- **Without a domain:** [the Tailscale guide](../guides/reach-it-with-tailscale.md)
  ([0022](decisions/0022-tailscale-guide.md)): `tailscale serve` gives
  `https://<machine>.<tailnet>.ts.net` a Let's Encrypt certificate Tailscale
  renews, which meets the PWA's need. Members install Tailscale on their
  phones; the server is shared with them or they join the family's tailnet.
  The machine name shows in public certificate logs. Funnel is left out.

## First admin

- A fresh install ends by printing a set-up link: 1 hour, single use; until
  an admin exists every page leads to set-up
  ([accounts 0005](../accounts-and-access/decisions/0005-first-admin.md)).
- `sudo nothomealone setup-link` prints a new one while no admin exists
  ([0011](decisions/0011-admin-commands.md)). The container has no installer
  to print the first one, so its admin runs `setup-link` through
  `docker compose exec`.
- **Locked-out only admin:** `sudo nothomealone reset-admin <username>` prints
  a one-time, 1-hour link where they set a new password and second factor.
  Both commands write to the audit log, and a reset alerts every other admin
  ([accounts 0024](../accounts-and-access/decisions/0024-server-commands-in-audit-log.md)).

## Server commands

`/usr/local/bin/nothomealone`, root only. In the container the same commands
run through `docker compose exec`, where they apply.

| Command | Runs as | Does |
|---|---|---|
| `setup-link` | service user | New set-up link while no admin exists ([0011](decisions/0011-admin-commands.md)) |
| `reset-admin <username>` | service user | One-time link to reset an admin's sign-in ([0011](decisions/0011-admin-commands.md)) |
| `backup` | service user | Takes a backup now ([0007](decisions/0007-backups.md)) |
| `backup-target <folder>` | root | Sets the off-server folder for archives ([0007](decisions/0007-backups.md)) |
| `map-area [<area>] [--yes]` | service user | Shows the map file, or an area's size and the free space; with `--yes` downloads it ([location maps](../location/maps.md#the-map-file)) |
| `restore <snapshot or archive>` | root | Restores data, files and, from an archive, the key ([0009](decisions/0009-restore-command.md)); in the container through `docker compose run` ([0021](decisions/0021-restore-in-the-container.md)) |
| `update-from-ui on\|off` | root | Switches updating from Settings ([0005](decisions/0005-helper-service.md)) |
| `update-recover` | root | Resumes after an interrupted update ([updates](updates-and-backups.md#updating-from-settings)) |

## As built (container)

- **Assets:** each release also holds `compose.yaml` (`image:` is
  `ghcr.io/<owner>/nothomealone:<tag>`) and `image-digest.txt`, both listed in
  the signed `SHA256SUMS`.
- **Tag rule:** the Compose tag is the major `X`, or `0.Y` while the major is 0,
  so a pull never crosses a breaking change. A new major means editing the tag.
- **Network:** `network_mode: host`, the app on 127.0.0.1, so a proxy in front
  works as for the script install and each client keeps its own address for the
  rate limits.
- **User and key:** the image runs as uid/gid 10001. Compose mounts the key as a
  secret at `/run/secrets/secret.key`.
- **Restore:** a key from an archive can't replace the secret, so restore
  leaves it as `/var/lib/nothomealone/restored-secret.key` for the admin to
  copy out. The steps are in [`deploy/container/README.md`](../../deploy/container/README.md).
