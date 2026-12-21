# 0009: A backup holds the database and the uploaded files together

Every backup is a snapshot of the database taken together with the uploaded
files folder, so a restore never loses chat images.

- **Status:** Amended by [0008](0008-file-storage.md#amendment-2026-12-20-a-files-folder) (snapshots are kept in the files folder, beside the files), 2026-12-20. Agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

not-unreachable backs up its SQLite file with `VACUUM INTO` and skips
resource files; the-office has no backup of attachments
([the-office-stack.md](../research/the-office-stack.md#file-storage--adapt)).
NotHomeAlone keeps files in the data volume ([0008](0008-file-storage.md)).

## Decision

- A backup is a `VACUUM INTO` snapshot of the database plus the
  `<files root>/files/` folder (`<data>/files/` unless a files folder is set),
  taken together, so the metadata and the files match. Snapshots are kept in
  the files root's `backups/`, beside the files, so they can hard-link them.
- How backups are scheduled, where they go and how they are restored stays
  with [installation](../../installation/README.md).

## Reasons

- Chat images are family data; losing them on a restore would surprise
  members.
- Taking both together keeps every file row pointing at a file that exists.

## Alternatives rejected

- **The database only, as in not-unreachable:** a restore brings back
  messages whose images are gone.
