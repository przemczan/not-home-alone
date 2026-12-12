# 0003: 100 MB per file, 10 per message, no quota but a free-space reserve

A file is at most 100 MB by default, and a message holds up to 10. There is no
storage quota; uploads stop while the disk's free space is under a reserve.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

One size limit per instance applies to every upload; how large was left to
chat ([architecture 0008](../../architecture/decisions/0008-file-storage.md)).
familyhub.pl takes 5 images of 10 MB each
([research](../../product/research/familyhub-chat.md#main-flows)). Paid plans
and their limits are out
([product 0011](../../product/decisions/0011-across-modules.md)). The database,
its snapshots and backups live on the same filesystem as the files
([installation 0006](../../installation/decisions/0006-update-rollback-with-files.md)),
often a Pi's small disk ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).

## Decision

- **Size limit:** 100 MB per file by default. This is the instance's limit of
  architecture 0008, for every upload, not one of chat's own; an admin changes
  it in the family settings.
- **Files per message:** up to 10.
- **No quota** per member or for the instance.
- **Free-space reserve:** every upload through the storage port is refused
  while the data volume's free space is under a reserve, 2 GB by default, so
  the database, backups and updates keep room.
- **Storage use:** admins see chat's storage use per member in settings.

> The 100 MB is the per-instance limit of architecture 0008, not a chat-only
> one. (the answerer)

> The free-space reserve guards every upload through the storage port, not
> just chat's. Add a question to installation's README for the alert an admin
> gets when free space nears the reserve, tagged for the installation
> leftovers Grilling. (the answerer)

## Reasons

- 100 MB fits a minute or two of 1080p phone video and every document; tus streams
  it to disk, so memory stays flat on the Pi. An admin with a large disk can
  raise it.
- It is the family's own disk; the real risk is a full disk breaking the
  database and backups, which the reserve prevents.

## Alternatives rejected

- **25 MB, fixed:** refuses most phone videos.
- **1 GB by default:** one upload can fill a small Pi disk.
- **A quota per member, or for the instance:** a limit the family must manage
  on its own disk, with no gain over the reserve.
