# 0009: One command restores a snapshot or an archive

`sudo nothomealone restore <snapshot or archive>` puts back the database and the
files, and the key from an archive, after keeping a copy of the current data.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable documents a manual restore: stop the service, put the file
back with the right mode, remove `-wal` and `-shm`, start, and on a new host
put back the master key
([helpers research](../research/not-unreachable-helpers.md#backup-unit-and-timer)).
NotHomeAlone's backups are snapshots and archives ([0007](0007-backups.md)).

## Decision

- `sudo nothomealone restore <snapshot or archive>`:
  1. stops the service;
  2. keeps the current database and files as a snapshot first;
  3. puts back the database and the files, and `secret.key` from an archive;
  4. starts the service and checks its health.
- **On a new server:** install, then restore the archive.
- **In the container:** `docker compose exec nothomealone nothomealone restore
  …` ([0002](0002-install-methods.md)).

## Reasons

- A restore happens on a bad day, rarely; one command that keeps the current
  data first can't be got wrong the way manual `-wal`/`-shm` steps can.

## Alternatives rejected

- **Documented manual steps only, as in not-unreachable:** easy to get wrong,
  and with files and a key there are more steps.
