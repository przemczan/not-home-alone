# The install script

What the install script does, step by step, the paths and units it creates,
and how it upgrades and uninstalls. It carries over not-unreachable's script
without SMB and shared folders ([0004](decisions/0004-install-script.md)).

## Two scripts

- **The one-liner**, attached to each release as `install.sh`:
  `curl -fsSL …/releases/latest/download/install.sh | sudo bash`, options
  after `bash -s --`. It downloads the release, verifies `SHA256SUMS` and its
  signature ([0013](decisions/0013-release-signing.md)), then runs the
  tarball's installer.
- **The tarball installer** installs, upgrades and uninstalls; it downloads
  and verifies nothing.
- **Options:** `--public-origin URL`, `--language pl|en`, `--with-caddy`,
  `--yes`, `--uninstall [--purge]`, `--apply-update` (the helper's); the
  one-liner adds `--version X.Y.Z` and `--tag TAG`, the release's tag, such
  as `web-1.2.3_mobile-0.4.0`, which `nothomealone update` passes.
- **Git mode** ([git mode](git-mode.md), [0027](decisions/0027-git-mode-test-instances.md)):
  `--update-from-git URL --branch NAME [--branches GLOB]`, on a first install
  only. `URL` is `https://…`, `ssh://…` or `git@host:owner/repo(.git)`; the
  branch, the one the instance starts on, is a safe ref name (no `..`, no
  leading `-`, 255 characters at most). `--branches` is a glob of the branches
  Settings may switch to (`*` matches `/` too; `main` is always allowed), and
  `--branch` must be `main` or match it. An upgrade warns and ignores
  `--update-from-git` and `--branch`, and refuses `--branches`. Before it
  changes anything and in its summary, the installer says "Anyone who can push
  a branch to this repository can run code as root on this instance." and how
  `--branches` narrows that.

## Steps

1. **Preflight**, before anything changes: root; a supported system
   ([0001](decisions/0001-supported-systems.md)); systemd 252+; glibc; the
   tarball's architecture matches the system's; enough free disk space; no
   update from Settings running. The system and architecture checks follow
   the [os-release rule](research/raspberry-pi-os-release.md#the-preflight-rule):
   - The system is accepted by `/etc/os-release`'s `ID` and `VERSION_ID`,
     never by `ID_LIKE`. 64-bit Raspberry Pi OS passes as `debian` 12+.
   - In git mode it also **refuses** under 2 GiB of memory plus swap (even
     with `--yes`) and under 4 GiB free in `/var/lib`, and warns under 4 GiB of
     memory plus swap. It installs git (apt or dnf) and the `nothomealone-build`
     user.
   - `ID=raspbian`, 32-bit Raspberry Pi OS, is refused by name.
   - The architecture is checked twice: `uname -m` for the kernel and, on apt
     systems, `dpkg --print-architecture` for the userland. Both must match the
     tarball, so a 64-bit kernel under a 32-bit userland is refused.
2. **Service user** `nothomealone`, a system user whose ID systemd picks,
   made by `systemd-sysusers`.
3. **Release** unpacked to `/opt/nothomealone/<version>/`, with its own Node
   24 ([0003](decisions/0003-bundled-node.md)); `current` swapped to it.
4. **Secret key** `secret.key`: 32 random bytes, made only if missing, never
   overwritten.
5. **Config** `config.env`, written once on a first install: the public
   address and the default language, asked or given by option
   ([product 0003](../product/decisions/0003-ui-languages.md)). In git mode it
   also holds `NOTHOMEALONE_UPDATE_SOURCE=git`, `NOTHOMEALONE_UPDATE_REPOSITORY`,
   `NOTHOMEALONE_UPDATE_BRANCH` and, with `--branches`,
   `NOTHOMEALONE_UPDATE_BRANCHES`; a release install has them as comments.
   Only root editing the file changes the mode. A git-mode first install also
   writes the build user's `selected-branch` with the starting branch.
6. **Units, polkit rule, CLI wrapper** written; the service enabled and
   started. The service migrates the database before it reports ready
   ([architecture 0002](../architecture/decisions/0002-sqlite-database.md)).
7. **Caddy**, only with `--with-caddy` ([0010](decisions/0010-outside-access.md)).
8. **Checks:** the layout audit and the `systemd-analyze security` exposure
   gate; either failing fails the install.
9. **Finish:** on a first install, prints the set-up link
   ([0011](decisions/0011-admin-commands.md)), the proxy examples unless Caddy
   was set up, and a warning that a backup archive holds everything, the key
   included ([0008](decisions/0008-secret-key-in-archives.md)).

## Paths

| Path | Owner, mode | What |
|---|---|---|
| `/opt/nothomealone/<version>/`, `current` symlink | root, 0755 | Releases, read-only; Node, the installer and the signing keys inside |
| `/usr/local/bin/nothomealone` | root, 0755 | The CLI wrapper |
| `/usr/lib/nothomealone/` | root, 0644 files | The helper's files and its polkit rule |
| `/etc/nothomealone/config.env` | root:service, 0640 | Settings |
| `/etc/nothomealone/credentials/secret.key` | root, 0600 | The one secret, given by `LoadCredential=` |
| `/var/lib/nothomealone/db/` | service, 0700 | The SQLite database |
| `/var/lib/nothomealone/files/` | service, 0700 | Uploaded files ([architecture 0008](../architecture/decisions/0008-file-storage.md)) |
| `/var/lib/nothomealone/files-incoming/` | service, 0700 | Uploads being written, renamed into `files/` once whole ([architecture 0017](../architecture/decisions/0017-write-once-storage-port.md)) |
| `/var/lib/nothomealone/backups/` | service, 0700 | Snapshots ([0007](decisions/0007-backups.md)) |
| `/var/lib/nothomealone/files-folder.json` | service, 0600 | The files folder in use and the one wanted next |
| `<files folder>/` | service, 0700 | Optional, chosen in Settings › Files: then it holds `files/`, `files-incoming/` and `backups/` instead of the three rows above |
| `/var/lib/nothomealone/updates/` | service, 0700 | Downloaded releases waiting for the helper |
| `/var/lib/nothomealone-update/` | root, 0755 | The helper's status and work folder |
| `/run/nothomealone/` | service, 0700 | Runtime folder, holds request files |
| `/var/lib/nothomealone-build/` | `nothomealone-build` | Git mode only: the build user's home and state: the clone, `head.json`, `built.json`, `build-status.json`, `selected-branch` (0640), `switch.json`, the build's worktree, `out/` (the tarball) and `.ssh/` (a deploy key) |

Those three rows are the default. With a files folder set, the three stay
together on its one filesystem, and the data folder keeps `db/` and the rest
([updates and backups](updates-and-backups.md#the-files-folder)). The unit's
`ProtectHome=yes` hides `/home` and `/root`, and the service user can't enter a
desktop's `/media/<user>` automounts: use `/mnt` or `/srv`.

Logs go to journald only. In the container, `/var/lib/nothomealone` is the one
volume and the key is the one secret ([0002](decisions/0002-install-methods.md)).

## Units

- `nothomealone.service`: `Type=notify`, its own user, `ProtectSystem=strict`,
  no capabilities, private tmp and devices, `UMask=0077`; listens on
  `127.0.0.1`. It also runs the daily backup ([0007](decisions/0007-backups.md));
  with a backup target set, a drop-in adds that folder to `ReadWritePaths=`,
  and `files-folder.conf` does the same for a files folder.
- `nothomealone-update.service` and `nothomealone-update-apply.service`: the
  helper ([updates](updates-and-backups.md#the-helper-service)). Only the main
  service is enabled.
- `nothomealone-update-git-check.service`, `nothomealone-update-build.service`
  and `nothomealone-update-switch.service`, git mode only: run as
  `nothomealone-build`, hardened, with the data and the credentials out of
  reach, and all three in the exposure gate. The check fetches the selected
  branch, the build makes the tarball
  ([git mode](git-mode.md#what-runs)), and the switch looks at or selects a
  branch ([switching branches](git-mode.md#switching-branches)). The polkit rule lets the service user
  start them, and `update-from-ui off` removes that.

## Upgrade

([0012](decisions/0012-upgrade-and-uninstall.md))

- Run `sudo nothomealone update`
  ([from the server's shell](updates-and-backups.md#updating-from-the-servers-shell)),
  run the one-liner again, or update from Settings
  ([updates](updates-and-backups.md#updating-from-settings)).
- The new release is unpacked beside the others and `current` swapped
  atomically; config, key, data and the user are kept; units, rules and the
  CLI are rewritten; files the release no longer ships are deleted.
- Before migrating, a full backup is taken
  ([0006](decisions/0006-update-rollback-with-files.md)).
- The previous release is kept, older ones pruned.

## Uninstall

([0012](decisions/0012-upgrade-and-uninstall.md))

- `--uninstall` removes the code, units, polkit rule, CLI and update state;
  it keeps config, key, data and the user, and the unit's drop-ins in
  `nothomealone.service.d/`, which let the service write the backup target and
  the files folder that data names.
- `--purge` removes those too, after the admin types `delete everything`.
- Caddy stays installed; only NotHomeAlone's own site file is removed.

## As built

What the scripts in `deploy/installer/` and `deploy/bin/nothomealone` settled beyond the steps
above:

- **Exit codes:** 0 done, 1 failed or refused, 2 a wrong option; the `nothomealone` command uses
  the same codes.
- **Free space:** the preflight needs 500 MB free for `/opt` and 2 GB for `/var/lib`.
- **Releases:** each is copied to `/opt/nothomealone/.<version>.partial`, then renamed into place.
  `previous` points at the release `current` pointed at before; only those two are kept, and
  stale `.partial` and `.old` folders are deleted. Running an installed release's own
  `installer/install.sh` uses its folder as it is, which is the rollback path.
- **The migration check:** before an upgrade stops the service, the staged release checks the
  database's applied migrations, read-only as the service user
  (`nothomealone check-migrations <staged folder>`, which runs the staged release's
  `cli.js check-migrations --running-journal /opt/nothomealone/current/server/drizzle/meta/_journal.json`).
  A tag the new release's journal lacks (`migrations-missing`) or the running release's lacks
  (`rollback-unsafe`) makes it exit 3, and the installer stops with the service still running. A
  running release without a journal is checked against the new one only; `--apply-update` doesn't
  check, as the app did before it started the helper.
- **The pre-update backup** is taken by the release installed so far, before the swap
  (`nothomealone backup --pre-update`), as the new one would migrate the database first. If that
  release doesn't know `--pre-update` (exit 2), the upgrade warns and goes on; any other failure
  starts the old release again and stops.
- **Rollback by hand:** when a check or the start fails after the swap, the installer prints
  `systemctl stop nothomealone`, then the previous release's `installer/install.sh --apply-update`,
  then `nothomealone restore <pre-update snapshot>`. The restore comes last because it starts
  `current`, and every server command opens the database with migrations: a newer `current` would
  migrate the restored data again. A downgrade warns the same way.
- **`--apply-update`**, the helper's contract: it asks nothing and updates only an existing install
  (`current`, `config.env` and the key present). It puts the release in place, writes the units,
  the CLI and the sysusers file, reloads systemd and runs the checks; it never stops or starts the
  service, takes a backup, prints a link or touches Caddy. Its rollback is
  `bash /opt/nothomealone/previous/installer/install.sh --apply-update`.
- **Caddy:** NotHomeAlone's site is `/etc/caddy/sites/nothomealone.caddyfile`, and
  `/etc/caddy/Caddyfile` gets one marked `import /etc/caddy/sites/*.caddyfile` line if it lacks
  it. An upgrade rewrites the site file while it exists.
- **For the helper Task**, the installer keeps each list in one place: `EXPOSURE_LIMITS` (unit and
  `systemd-analyze security` limit), `layout_rows` (the audit), `UNINSTALL_PATHS` and
  `apply_update_main`; the wrapper keeps its commands in `ROOT_COMMANDS`.
