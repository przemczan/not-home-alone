# 0017: The storage port writes files once and holds deletions during a snapshot

The storage port moves a finished upload into `files/` once and never writes
it again; a deletion is recorded first and unlinked later, never while a
snapshot is taken. So every file a snapshot's database names is in it.

- **Status:** Amended by [0008](0008-file-storage.md#amendment-2026-12-20-a-files-folder) (`files-incoming/` sits beside `files/` in the files folder, not necessarily in the data folder), 2026-12-20. Agreed, 2026-12-12, in [Grilling: API lifecycle: versions, old mobile apps and the OpenAPI file](/tasks/1658340d-fd56-40e6-a19a-b124d8e76e11).

## Context

A snapshot is a `VACUUM INTO` copy of the database plus hard links of
`<data>/files/` ([installation 0007](../../installation/decisions/0007-backups.md));
hard links cost no space only if a file never changes in place
([installation 0006](../../installation/decisions/0006-update-rollback-with-files.md)).
Files sit behind a storage port and arrive over tus
([0008](0008-file-storage.md)). A file deleted between the database copy and
the linking would leave the snapshot naming a file it lacks.

## Decision

1. **Write-once:** each file gets a random ID. An upload, tus parts included,
   is written to `<data>/files-incoming/`, fsynced, then renamed to
   `<data>/files/<id>` and made read-only; it is never opened for writing
   again. A new version, such as a resized image, is a new ID.
2. **Same filesystem:** `files-incoming/` is beside `files/`, in the same files
   folder (the data folder by default), so the rename is atomic and the hard
   links work. `backups/` is on that filesystem too.
3. **Order of a new file:** the rename into `files/` comes before its row is
   committed. A crash in between leaves a file with no row, which the start
   sweep removes.
4. **Deleting:** removes the file's row and adds a pending deletion row in the
   same transaction; the port unlinks pending files later, and a file already
   gone counts as unlinked.
5. **Snapshot hold:** a snapshot takes a hold in the port; pending unlinks wait
   while `VACUUM INTO` runs and `files/` is hard-linked, then resume.
6. **Start sweep:** at start the port unlinks pending files, removes files in
   `files/` with no row, and clears `files-incoming/`. A restored snapshot
   goes through the same sweep.

> Two details for the ADR. (a) The upload staging folder must be under the
> data folder on the same filesystem as files/, or the rename isn't atomic and
> the hard-link snapshot breaks. Name it, for example <data>/files-incoming/,
> and have the start sweep clear it too. (b) Order: rename into files/ comes
> before the row is committed. A crash in between leaves a file with no row,
> and the start sweep removes it. A restored snapshot goes through the same
> start sweep. Link installation 0006/0007, which already depend on the
> write-once rule. (the answerer)

## Reasons

- A pending deletion row survives a crash, so no file is lost mid-snapshot and
  none is left orphaned.
- A hold delays only unlinks; a member's delete returns at once.
- One rename makes a file appear whole or not at all, so a snapshot never
  links a partial upload.

## Alternatives rejected

- **A lock that blocks deletes until a snapshot ends, no pending table:** a
  member's delete waits for the snapshot, and unlinks are forgotten after a
  crash.
- **Writing uploads straight into `files/`:** a snapshot could link a partial
  file.
