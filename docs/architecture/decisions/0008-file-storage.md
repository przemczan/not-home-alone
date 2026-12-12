# 0008: Uploaded files on disk in the data volume, behind a storage port

Chat images and files are stored on disk in the data volume, with their
metadata in SQLite. Uploads are resumable over tus and downloads support Range,
behind a storage port.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office keeps attachments in its data folder, with Files spaces behind one
port (local, S3, SMB); not-unreachable takes resumable tus uploads and serves
Range downloads
([the-office-stack.md](../research/the-office-stack.md#file-storage--adapt)).
Phones in a shop often have poor signal. The install goal is one volume
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).

## Decision

- **Where:** files under `<data>/files/` in the data volume; their metadata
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
