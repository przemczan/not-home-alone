# 0007: One backup command, run daily by the app, with an optional copy off the server

`nothomealone backup` is the one way a backup is taken. The app process runs it
daily under both install methods, keeps 7 on the server, and copies each as an
archive to a folder the admin has mounted, when one is set.

- **Status:** Amended by [0028](0028-backup-retention.md) (the counts kept are now the defaults of a setting), 2026-12-24. Amended by [architecture 0008](../../architecture/decisions/0008-file-storage.md#amendment-2026-12-20-a-files-folder) (snapshots are in the files folder; the free-space reserve counts its disk too), 2026-12-20. Agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable backs up the database only, daily from a systemd timer, keeps
7 on the same disk, and sends nothing off the host
([helpers research](../research/not-unreachable-helpers.md#backup-unit-and-timer)).
A backup must hold the database and the files together
([architecture 0009](../../architecture/decisions/0009-backups-cover-files.md)).
The container image has no systemd ([0002](0002-install-methods.md)).

## Decision

- **One command:** `nothomealone backup`, run as the service user, takes a
  snapshot: a `VACUUM INTO` copy of the database and hard links of
  `<files root>/files/` ([0006](0006-update-rollback-with-files.md)). The daily
  schedule, the update and an admin by hand all run it.
- **Schedule:** the app process runs it once a day, under both install
  methods. There is no systemd backup timer. This is the simplest way to give
  the script install and the container the same daily backup: the container
  has nothing else to run a schedule, and the host needs no cron entry.
- **On the server:** snapshots in `<files root>/backups/` (`<data>/backups/`
  unless a files folder is set), the newest 7 daily ones
  kept; pre-update backups are kept apart, the newest 3.
- **Off the server:** `sudo nothomealone backup-target <folder>` sets a folder
  the admin has mounted (USB disk, NAS). After each daily snapshot the app
  writes it there as one `.tar` archive, keeping the newest 7. In the
  container the folder is a second, optional mount set in the Compose file.
- **Owner and mode:** snapshots and archives belong to the service user, mode
  0600 (folders 0700).

## Reasons

- One command means one tested code path for the schedule, the update and the
  admin.
- A copy on another disk survives a dead SD card or disk.
- The admin mounts the disk with the system's own tools, so the app needs only
  write access to that folder, not a mount privilege.

## Alternatives rejected

- **A systemd timer for the script, a host cron for the container:** two
  schedules to document and test for one job.
- **Same disk only, copied off by hand:** a family won't do it.
- **Built-in cloud upload (S3, restic):** credentials and a service to run for
  a family that has a USB disk.
