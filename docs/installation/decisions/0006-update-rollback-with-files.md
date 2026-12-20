# 0006: An update backs up files too, and stored files are write-once

Before migrating, an update takes a full backup, the database and the uploaded
files, and a rollback restores both. This works because the storage port
writes a file once and never changes it in place.

- **Status:** Amended by [architecture 0008](../../architecture/decisions/0008-file-storage.md#amendment-2026-12-20-a-files-folder) (the one filesystem is the files folder's), 2026-12-20. Agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable's rollback restores only the pre-migration database
([helpers research](../research/not-unreachable-helpers.md#update-helper-verify-and-apply)).
NotHomeAlone migrates at start after a `VACUUM INTO` snapshot
([architecture 0002](../../architecture/decisions/0002-sqlite-database.md)),
and a backup holds the database and the files together
([architecture 0009](../../architecture/decisions/0009-backups-cover-files.md)).
[Architecture 0008](../../architecture/decisions/0008-file-storage.md) doesn't
say whether a stored file can change.

## Decision

- **Pre-update backup:** before the new release migrates, the update runs the
  backup command ([0007](0007-backups.md)), giving a full backup.
- **Rollback** restores the database and the files from that backup, then
  starts the previous release.
- **Write-once rule of the storage port:** a file is written once under its ID
  and never changed in place; a new version is a new file. So the files part of
  a backup is hard links and costs no space.
- **Same filesystem:** `files/`, `files-incoming/` and `backups/` live together
  on one filesystem: the files folder, which is `/var/lib/nothomealone/` (or
  the one volume of the container) unless an admin chooses another in
  Settings › Files.

## Reasons

- Keeps architecture 0009's rule for every backup, the update's included.
- Hard links cost almost nothing on a Pi's disk; they need the write-once rule
  and one filesystem.

## Alternatives rejected

- **Database only, migrations never touch files:** breaks 0009's "together"
  and leaves rows pointing at files a rollback can't account for.
- **No file backup before an update:** the same, with nothing to restore.
