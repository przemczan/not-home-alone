# 0008: Uploaded files on disk in the data volume, behind a storage port

Chat images and files are stored on disk in the data volume, with their
metadata in SQLite. Uploads are resumable over tus and downloads support Range,
behind a storage port.

- **Status:** Amended 2026-12-20 (the files can sit in another folder, chosen in Settings › Files; see [Amendment](#amendment-2026-12-20-a-files-folder)). Agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office keeps attachments in its data folder, with Files spaces behind one
port (local, S3, SMB); not-unreachable takes resumable tus uploads and serves
Range downloads
([the-office-stack.md](../research/the-office-stack.md#file-storage--adapt)).
Phones in a shop often have poor signal. The install goal is one volume
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).

## Decision

- **Where:** files under `<files root>/files/`, by default `<data>/files/` in
  the data volume (the [files folder](#amendment-2026-12-20-a-files-folder)
  can move the root); their metadata
  (name, type, size, owner, family) in SQLite ([0002](0002-sqlite-database.md)).
- **Port:** modules store and read files through a storage port; the first
  adapter is the local disk. S3 or a NAS can be another adapter later.
- **Uploads:** resumable, over tus, under `/api/v1/uploads`. They stream to
  disk and are never held whole in memory.
- **Limit:** a size limit per instance applies to every upload. Which files
  and how large stays with [chat](../../chat/README.md).
- **Downloads:** Range requests with an ETag, so media can seek and resume.
- **Backups** cover these files ([0009](0009-backups-cover-files.md)).

## Reasons

- One volume holds the database and the files, so one backup holds both.
- tus resumes an upload after a dropped connection, and has client libraries
  for iOS and Android, so it fits the mobile app ([0006](0006-api-shape-and-versioning.md)).
- Streaming keeps memory flat on a 2 GB server ([0001](0001-minimum-target-server.md)).
- A port keeps a later move to a NAS or S3 a new adapter, not a rewrite.

## Alternatives rejected

- **Single-request uploads:** a dropped connection restarts a large photo
  from zero on a phone.
- **Files as blobs in the database:** bloats the SQLite file and every
  snapshot taken before a migration.
- **S3-compatible storage from the start:** a second service to run for a
  family that has one disk.

## Amendment 2026-12-20: a files folder

An admin can choose a **files folder** in Settings › Files, such as a bigger
or an external disk, so the app and the database run on a small disk while
uploads and their snapshots sit elsewhere.

- **Layout:** the files folder (the "files root") holds `files/`,
  `files-incoming/` and `backups/`, which includes the pre-migration
  snapshot. `DATA_DIR` keeps `db/`, `media-work/`, `snapshot-work/`, the lock,
  the restore marker and `files-folder.json`, the state: the folder in use, the folder
  wanted at the next start, and any leftover. The default files folder is
  `DATA_DIR`, so an install that never sets it is unchanged. SQLite never
  writes in the files folder: each database copy for `backups/` is made with
  `VACUUM INTO` in `snapshot-work/` and copied in as a plain file, because
  SQLite needs working file locks and the files folder may be a network share.
- **Snapshots beside the files:** `backups/` stays on the files' filesystem,
  so snapshots keep hard-linking the files and cost no space
  ([0009](0009-backups-cover-files.md)). `files-incoming/` stays beside
  `files/`, so the rename stays atomic ([0017](0017-write-once-storage-port.md)).
  The rule is now: `files/`, `files-incoming/` and `backups/` share one
  filesystem. The backup target (archives) may be on a third disk.
- **Checks when saving:** the folder is absolute, exists, is a folder, isn't
  reached through a symlink, isn't inside the data folder, the current files
  folder or the backup target (nor they inside it), isn't on the backup
  target's disk (and a backup target is refused on the files folder's disk),
  and is empty (a `lost+found` is fine) or holds a NotHomeAlone layout, marked
  by `.nothomealone-files`, left by an earlier move. A folder the server can't
  write yet is saved as pending, and the screen shows how to give access.
- **The move happens at the next start:** under the data lock, before anything
  reads the files, the files and snapshots move. When a hard link works between
  the two folders they are linked. Otherwise each file is copied into
  `.moving/`, fsynced and renamed into place, keeping the snapshots' hard
  links, with free space checked first. That covers two mounts of one disk
  too: systemd's `ReadWritePaths=` and container volumes mount each folder on
  its own, and Linux links across no mount, so a probe link decides, not the
  device. The configured folder switches only once everything is across; then
  the old `files/`, `files-incoming/` and `backups/` are removed. Stopped
  midway, the old folder is still whole and serving, and the next start goes
  on.
- **If it can't be used:** when the new folder is missing, unmounted, not
  writable, not empty, out of space or the move failed, the server starts from
  the old folder and Settings › Files says why. When the folder in use lacks
  the `.nothomealone-files` marker the move left in it (its disk not mounted),
  the server refuses to start rather than serve an empty mount point. The
  marker decides, not the device number, which changes with the order the
  disks are found in at boot.
- **State outside the database:** the setting lives in `files-folder.json`,
  because it is needed before the database is opened, and a restore must not
  change it.

### Reasons

- A small SD card or SSD holds the app and database; photos and video are what
  grow.
- Keeping snapshots with the files keeps the hard-link backup free of extra
  space, which the rule of one filesystem needs.
- A move at start, under the lock, means nothing reads or writes the files
  while they move, and a crash leaves the old folder whole.

### Alternatives rejected

- **Only `files/` on the other disk:** snapshots could no longer hard-link it;
  each would copy every file.
- **Moving the files while the server runs:** needs a lock on every upload and
  download for the whole copy.
- **Keeping the setting in the database:** a restore would bring back an old
  value, and it is read before the database opens.
