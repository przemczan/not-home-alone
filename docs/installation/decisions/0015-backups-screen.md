# 0015: Settings › Backups shows each kind of backup, free space and failures

Admins see the last snapshot and the copy off the server, with each one's
result, what is kept, and the free space. Restore stays a server command, and
the screen shows it to copy.

- **Status:** Amended by [0028](0028-backup-retention.md) (the screen also sets how many backups are kept), 2026-12-24. Agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

The app takes a snapshot daily and keeps 7 daily and 3 pre-update ones. When
a folder is set, it copies each daily snapshot off the server as an archive
([0007](0007-backups.md)). A restore stops the service
([0009](0009-restore-command.md)). Uploads stop while free space on the data
volume is under a reserve, 2 GB by default
([chat 0003](../../chat/decisions/0003-file-size-and-free-space-reserve.md)).

## Decision

**Settings › Backups**, for admins:

- **An Alert at the top** while the last daily snapshot or its copy failed
  ([0016](0016-backup-alerts.md)).
- **On the server**, a Card:
  - the last snapshot: its time, its size, and an ok or failed Badge with
    the reason;
  - the next scheduled run;
  - the snapshots kept (7 daily, 3 pre-update) as a list, each with its
    `restore` command in a CopyField;
  - **Back up now**.
- **Off the server**, a Card:
  - the target folder, or "Not set" with a CopyField for
    `sudo nothomealone backup-target <folder>`. In the container it shows the
    Compose file's optional mount instead;
  - the last archive's time and result;
  - free space on the target.
- **Free space** on the data volume, shown against the upload reserve
  ([0017](0017-free-space-alert.md)).
- **No restore button:** restore stays a server command
  ([0009](0009-restore-command.md)).

## Reasons

- An admin sees at a glance that backups work, and where they go.
- A restore stops the service and happens rarely, on a bad day. A command
  run on the server can't be clicked by mistake, and it can't lose its own
  page halfway.

## Alternatives rejected

- **A Restore button in the app:** the app would stop itself while the screen
  waits. That needs a privilege path the helper service doesn't have.
- **Last backup time and result only:** hides a missing copy off the server
  and the disk filling up.
