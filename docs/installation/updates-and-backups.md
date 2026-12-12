# Updates and backups

The helper service, the one root action, updates from Settings with rollback;
backups of the database and files run unprivileged, daily, with an optional
copy off the server, and one command restores them.

## The helper service

([0005](decisions/0005-helper-service.md))

- **One job:** updating from Settings. No mount, folder or backup helper.
- **On by default;** `sudo nothomealone update-from-ui off` removes its
  polkit rule, `on` puts it back. The helper rechecks the switch itself.
- **Not in the container,** which updates by pulling the image
  ([0002](decisions/0002-install-methods.md)).

### Privilege boundary

- The app, as the service user, writes a request file, mode 0600, under
  `/run/nothomealone/`, then starts `nothomealone-update.service`. The polkit
  rule lets the service user start that one unit and nothing else; no rule
  names the apply unit.
- **Verify** runs as root with `CAP_DAC_READ_SEARCH` only,
  `ProtectSystem=strict` and no network. It reads the request through a
  pinned folder (`O_NOFOLLOW`, owner, mode and size checked), copies the
  downloaded files into its own work folder, and reads only the copies.
- **Apply** runs as root with write access to the install's paths only, and
  localhost only.
- A compromised app can at most ask for a newer release signed with keys the
  installed release pins ([0013](decisions/0013-release-signing.md)).
- The install fails if `systemd-analyze security` scores a helper unit above
  its limit.

## Updating from Settings

1. The app checks for a new release and shows it in Settings. On an admin's
   request it downloads the tarball, `SHA256SUMS` and its signature into
   `/var/lib/nothomealone/updates/`.
2. **Verify:** signature against the installed release's keys, checksum,
   version (newer only) and architecture; unpacks with a reader that refuses
   links out, devices and setuid bits; starts apply.
3. **Apply:** runs the new installer with `--apply-update`; the service
   takes a full backup and migrates at start
   ([0006](decisions/0006-update-rollback-with-files.md)); apply checks it
   stays up and its health endpoint answers.
4. **Rollback** on any failure: stop, restore the database **and the files**
   from the pre-update backup, rerun the previous release's installer,
   start. If that fails too, the service is left stopped.
5. The result goes to a status file the app reads.
   `sudo nothomealone update-recover` resumes after an interruption.

## Backups

([0007](decisions/0007-backups.md), [architecture 0009](../architecture/decisions/0009-backups-cover-files.md))

- **One command:** `nothomealone backup` takes a **snapshot**: a `VACUUM INTO`
  copy of the database and hard links of `files/`. The daily schedule, the
  pre-update backup and an admin by hand all run it.
- **Schedule:** the app process runs it once a day, under both install
  methods; there is no systemd backup timer.
- **Write-once files:** the storage port writes a file once under its ID and
  never changes it in place, so a snapshot's files cost no space. Snapshots
  stay on the same filesystem as `files/`
  ([0006](decisions/0006-update-rollback-with-files.md)); how the port does it
  is [architecture 0017](../architecture/decisions/0017-write-once-storage-port.md).
- **Kept on the server:** in `/var/lib/nothomealone/backups/`, the newest 7
  daily snapshots, and the newest 3 pre-update ones apart.
- **Off the server:** `sudo nothomealone backup-target <folder>` sets a folder
  the admin has mounted (USB disk, NAS). After each daily snapshot the app
  writes it there as one `.tar` **archive**, keeping the newest 7. In the
  container the folder is an optional second mount in the Compose file.
- **What an archive holds:** the database, the files and `secret.key`.
  **Whoever holds an archive holds everything, the key included**
  ([0008](decisions/0008-secret-key-in-archives.md)).
- Snapshots and archives belong to the service user, mode 0600, folders 0700.

## Restore

([0009](decisions/0009-restore-command.md))

`sudo nothomealone restore <snapshot or archive>`:

1. stops the service;
2. keeps the current database and files as a snapshot;
3. puts back the database and files, and `secret.key` from an archive;
4. starts the service and checks its health.

On a new server: install, then restore an archive. In the container:
`docker compose exec nothomealone nothomealone restore …`; how it stops and
starts the app there is an [open question](README.md#open-questions).
