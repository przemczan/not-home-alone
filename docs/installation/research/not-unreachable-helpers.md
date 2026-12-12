# not-unreachable: the helper services and the backup unit

What not-unreachable's mount, folder and update helpers and its backup unit do, how
each is triggered and where its privilege stops, each marked carry over, adapt or
drop for NotHomeAlone. Facts only, read on 2026-12-12; the choices are for
"Grilling: installation and the helper service".

## How to read this

- Every source path is in not-unreachable's repository (`main`, commit `cfaf7b9`).
  `src/` is `deploy/mount-helper/src/`, `units/` is `deploy/systemd/`, `polkit/`
  is `deploy/polkit/`, `server/` is `apps/server/src/modules/`, `install.sh` is
  `deploy/install.sh`, `deployment.md` is `docs/design/deployment.md`,
  `install.md` is `docs/install.md`.
- The install script itself is in [not-unreachable-install.md](not-unreachable-install.md).
  The marks (carry over, adapt, drop) are defined there.

## The shared pattern

Every helper is triggered the same way (`deployment.md`; `server/resources/`,
`server/updates/`):

1. The app, as the unprivileged service user, writes a JSON request file, mode
   0600, under its own runtime folder `/run/not-unreachable/`
   (`units/not-unreachable.service`, `RuntimeDirectory=`).
2. It runs `systemctl --no-ask-password start <unit>`. A polkit rule lets the
   service user start that one unit and nothing else.
3. The root helper reads the request through a directory pinned with
   `O_NOFOLLOW` and checks on the open file: regular, owned by the service user,
   mode 0600, under a size cap (`src/request-file.mts`, `inRequestDirectory`, `readRequest`).
4. The app reads the result as the unit's exit code (`systemctl show -p
   ExecMainStatus`); the update helper also writes a status file.

- Helpers are TypeScript built to `.mjs`, import only `node:` built-ins, run by
  `/usr/bin/node` from `/usr/lib/not-unreachable/`, root-owned 0644
  (`deploy/mount-helper/package.json`; `scripts/release/assemble-bundle.sh`;
  `install.sh` `HELPER_FILES`:61-62).
- The install fails if `systemd-analyze security` scores a helper unit above its
  limit: 1.5 for folder and update, 3.0 for update-apply (`install.sh` `check_exposure`:822-831).
- **Carry over:** a request file plus a polkit-gated oneshot unit gives the app
  one narrow root action without root itself.

## Mount helper

- **Does:** mounts an SMB share the admin added as a resource. It validates every
  field (host, share, subfolder, user, password, SMB version), writes a 0600
  credentials file, runs `mount.cifs` with options it fixes itself (`nosuid,nodev,noexec`,
  owner the service user) under `/srv/not-unreachable/mounts/<id>`, then deletes
  the credentials (`src/mount-helper.mts`, `mount`, `parseRequest`). `stop` unmounts.
- **Triggered by:** the app writing `/run/not-unreachable/mount-requests/<uuid>.json`
  and starting `not-unreachable-mount@<uuid>.service` (`server/resources/mount-requests.ts`,
  `mount-runner.ts`). Polkit allows `start` or `stop` of exactly that unit pattern
  with a lowercase UUID (`polkit/50-not-unreachable.rules`), always installed.
- **Privilege:** root with `CAP_SYS_ADMIN CAP_DAC_OVERRIDE CAP_DAC_READ_SEARCH`,
  `NoNewPrivileges`; no `ProtectSystem` or other namespacing, as the mount must
  land in the host's namespace (`units/not-unreachable-mount@.service`).
- **Exit codes:** 0–5 general, 10–15 SMB outcomes (auth, unreachable, no share…)
  (`src/mount-helper.mts`, `EXIT_CODES`).
- **Drop:** NotHomeAlone has no SMB mounts, and this is the widest-privileged helper.

## Folder helper (allow-folder)

- **Does:** adds a local folder to the service's `ReadWritePaths=` drop-in
  (`/etc/systemd/system/not-unreachable.service.d/resources.conf`), after
  checking it is a real directory under an allowed prefix (`/srv,/mnt` by
  default), not a system folder, not overlapping the data, release or mount
  folders or an already allowed one; then `daemon-reload` and a restart 3 s later
  so the app can answer first (`src/folder-helper.mts`, `allow`; `src/folder-access.mts`, `checkFolder`).
- **Triggered by:** an admin request that needs password plus second factor,
  5 per 15 minutes (`deployment.md`, "Allowing folders from the admin interface");
  the server writes `/run/not-unreachable/folder-requests/allow-folder.json`
  `{"path": …}` and starts `not-unreachable-allow-folder.service` (`server/resources/folder-helper.ts`).
- **Polkit:** `polkit/51-not-unreachable-allow-folder.rules` allows `start` of that
  unit only, and is in `/etc/polkit-1/rules.d` only while `ALLOW_FOLDERS_FROM_UI=true`;
  `sudo not-unreachable allow-folders-from-ui on|off` switches it
  (`deploy/bin/not-unreachable` `switch_from_ui`:182-201). The helper rechecks the switch itself.
- **Privilege:** root, `CAP_DAC_READ_SEARCH` only, `ProtectSystem=strict` with the
  drop-in folder as the only writable path, no network (`units/not-unreachable-allow-folder.service`).
- **Drop:** NotHomeAlone serves no host folders; uploaded files live in its own data folder.

## Update helper (verify and apply)

- **Release source:** the app checks GitHub's latest release every 6 h; on an
  admin's request (password plus second factor, one at a time) it downloads the
  tarball, `SHA256SUMS` and `.sig` from a fixed GitHub URL into
  `/var/lib/not-unreachable/updates/` (`server/updates/github.ts`, `spool.ts`;
  `deployment.md`, "Updating from Settings").
- **Triggered by:** `/run/not-unreachable/update-requests/update.json`
  `{"requestId", "version"}` and a start of `not-unreachable-update.service`
  (`server/updates/helper.ts`). `polkit/52-not-unreachable-update.rules` allows
  `start` of that unit only, while `UPDATE_FROM_UI=true`. No rule names the apply unit.
- **Verify** (root, `CAP_DAC_READ_SEARCH` only, `ProtectSystem=strict`, no network;
  `units/not-unreachable-update.service`): takes a lock, rechecks the switch, copies
  the spooled files into its own work folder (checking owner, caps, free space)
  and reads only the copies; verifies the signature with the keys of the
  **installed** release, the checksum, version and arch; refuses anything not
  newer; unpacks with its own tar reader that refuses links out, devices and
  setuid bits; then starts the apply unit (`src/update-helper.mts`, `verify`;
  `src/release-verify.mts`; `src/release-archive.mts`).
- **Apply** (root, `CAP_CHOWN CAP_FOWNER CAP_DAC_OVERRIDE CAP_DAC_READ_SEARCH`,
  write access to the install's paths only, localhost only;
  `units/not-unreachable-update-apply.service`): runs the staged
  `install.sh --apply-update`, restarts the service (migrations run at start),
  checks it stays up 30 s and `/api/v1/health` answers 200 (`src/update-helper.mts`,
  `apply`, `healthy`).
- **Rollback:** on any failure, stop, restore the new pre-migration database
  backup, rerun the previous release's installer, restart; if that fails the
  service is left stopped (`src/update-helper.mts`, `rollBack`, `restoreDatabase`).
  `sudo not-unreachable update-recover` resumes after an interruption
  (`deploy/bin/not-unreachable` `ROOT_COMMANDS`:35).
- **Result:** the verify exit code, then `/var/lib/not-unreachable-update/status.json`,
  written atomically and read by the app (`server/updates/`).
- **Adapt:** "update from Settings" fits a family that won't use SSH. The rollback
  restores only the database, so uploaded files a migration changed would need
  covering too. Signing keys and URLs would be NotHomeAlone's own.

## Backup unit and timer

- **Does:** `dist/cli.js backup` writes the SQLite database with `VACUUM INTO` to
  `/var/lib/not-unreachable/backups/not-unreachable-<UTC>.sqlite` and keeps the
  newest 7; pre-migration backups are never pruned (`server/platform/backups.ts`,
  `backupDatabase`, `KEPT_BACKUPS`).
- **Not backed up:** the master key, the admin's shared folders, and nothing goes
  off the host (`deployment.md`, "Backups"; `install.md`, "Backups and restore").
- **Triggered by:** `not-unreachable-backup.timer`, `OnCalendar=daily`,
  `Persistent=true`, `RandomizedDelaySec=1h` (`units/not-unreachable-backup.timer`),
  enabled at install (`install.sh`:959); or `sudo not-unreachable backup`
  (`deploy/bin/not-unreachable` `SERVICE_USER_COMMANDS`:36).
- **Privilege:** runs as the service user with the service's own sandbox, no
  polkit and no root (`units/not-unreachable-backup.service`).
- **Restore:** stop the service, install the backup as the database file 0600,
  remove `-wal` and `-shm`, start; on a new host also put back the master key
  (`install.md`, "Backups and restore").
- **Adapt:** the timer and the unprivileged unit carry over, but a database-only
  backup misses NotHomeAlone's uploaded chat files, and same-disk copies don't
  survive a lost disk.

## The CLI wrapper

`/usr/local/bin/not-unreachable`, root only: `allow-folder`, the two
`*-from-ui on|off` switches, `update-recover` and `rotate-key` run as root;
`migrate`, `backup`, `setup-link` and `reset-admin` run as the service user in a
transient unit with the service's sandbox (`deploy/bin/not-unreachable`
`ROOT_COMMANDS`:35, `SERVICE_USER_COMMANDS`:36, `run_cli_unit`:113-123).
**Adapt:** drop the folder commands; the rest carry over.

## How the helpers are tested

- Unit tests with fake `execFile` for each helper, and the polkit rules evaluated
  to check which user, unit and verb they allow (`deploy/mount-helper/test/`).
- Root tests feed hostile requests on a real file system: symlinks swapped mid-run,
  hard links, FIFOs, wrong owners, oversized spool files (`deploy/mount-helper/test-root/`,
  run with sudo in `.github/workflows/ci.yml`).
- CI installs the real tarball, allows a folder as the UI does, mounts against a
  Samba container and runs a backup (`.github/workflows/install.yml`;
  `deploy/test/propagation.sh`). No test runs a whole update through verify and
  apply (`deploy/mount-helper/test/update-helper.test.ts` fakes the steps).
- **Carry over** for what is kept: the hostile-input root tests guard the privilege boundary.
