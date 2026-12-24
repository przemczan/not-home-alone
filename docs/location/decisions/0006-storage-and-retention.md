# 0006: Positions in two tables, 7 days of history by default, in backups

The server keeps each member's history of positions and their newest
position, in tables with `family_id`. History is kept 7 days by default; an
admin may set it from none to 30 days. A member deletes their own history,
and a Parent a Child's while the Child has no control. Backups include
history.

- **Status:** Amended by [installation 0028](../../installation/decisions/0028-backup-retention.md) (how many backups are kept is a setting, so deleted positions stay until newer backups replace them), 2026-12-24. Agreed, 2026-12-19, with the user, in [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). The user chose the 7-day default, who may delete, and history in backups; the rest is settled from the research and earlier decisions.

## Context

- One SQLite file, opened in the one Node process through Drizzle, on a
  server with 2 GB of memory
  ([architecture 0002](../../architecture/decisions/0002-sqlite-database.md),
  [0001](../../architecture/decisions/0001-minimum-target-server.md)).
- Every module table has a non-null `family_id`, filtered by the repositories
  ([architecture 0010](../../architecture/decisions/0010-family-key.md)).
- Other apps keep history from 1 to 30 days; the research suggests days
  rather than months, purged on a schedule
  ([other apps](../research/other-apps-features.md),
  [self-hosted](../research/location-apps-self-hosted.md)).
- A backup is a `VACUUM INTO` snapshot of the database with the files; 7 daily
  snapshots are kept, plus the newest 3 before updates, and each daily one is
  copied to the admin's disk or NAS
  ([architecture 0009](../../architecture/decisions/0009-backups-cover-files.md),
  [installation 0007](../../installation/decisions/0007-backups.md)).
- A removed member's private items are deleted by each module's handler
  ([modules 0012](../../modules/decisions/0012-removed-member-handler.md)). A
  switched-off module's data stays until an admin deletes it
  ([modules 0006](../../modules/decisions/0006-data-of-a-switched-off-module.md)).
- Any Parent runs a Child's account
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)),
  and a Child with control decides about their own location
  ([0002](0002-child-control-and-consent.md)).

## Decision

**Two tables.**

- `location_positions`, the history: `id` (the phone's UUID, the primary key,
  so a resent position is ignored), `family_id`, `member_id`, `recorded_at`
  (when the phone took the fix), `received_at`, `latitude` and `longitude`
  (degrees, as the phone gave them), `accuracy_m`, and `mode` (still, moving
  or live). An index on (`family_id`, `member_id`, `recorded_at`).
- `location_latest`, one row per member: the same fields for their newest
  position. The map reads it; an upload updates it only with a newer
  `recorded_at`.
- What else a member shares, such as battery level, comes with the
  [features Grilling](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c), as columns
  added then. Sharing settings (whom, paused until) are tables of their own,
  for the build.
- **Size:** about 100–200 positions a member a day at the starting intervals
  ([0003](0003-android-collection.md)), so a family of five keeps a few
  thousand rows for 7 days, a few MB. Our estimate.

**How long history is kept.**

- **Default: 7 days.** An admin sets the family's history in the module's
  settings: none (newest position only), 1, 7, 14 or 30 days.
- **Purge:** an hourly chore deletes positions older than the setting, by
  `recorded_at`. It runs while the module is switched off too, so history
  never outlives the setting.
- **The newest position stays** in `location_latest` past the setting, so the
  map can say "Last seen 9 days ago" when a phone stops sending, until a newer
  position, a deletion or the member's removal replaces it.
- Positions older than the setting are not stored when they arrive late from
  a queue.

**Who deletes.**

- **A member** deletes their own history, all of it, the newest position
  included.
- **A Parent** may delete a Child's history while the Child has no control of
  their own location ([0002](0002-child-control-and-consent.md)). It is
  recorded in the audit log
  ([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md)).
- Nobody else, admin included, deletes another member's history.

**Removed member and switched-off module.**

- **Member-removed handler:** deletes all the member's positions and their
  newest position. A position is the member's own, never a shared item kept
  under their name.
- **Switched off:** positions stay, hidden, and the purge keeps running. The
  delete-data handler deletes both tables when an admin deletes the module's
  data.

**Backups include history.**

- Positions are in the database, which every backup copies.
- A deleted or purged position stays in the daily snapshots and archives for
  up to 7 days, and in pre-update backups until 3 newer updates replace them.
  The deletion screen says so.
- A restore brings back positions older than the setting; the next purge
  deletes them.

## Reasons

- One row per member for the newest position keeps the map's query small on a
  Pi, whatever the history holds.
- A week answers "where was she this afternoon" and "did he get to school on
  Monday", while the database stays small and little is kept about a Child.
- Deleting follows who runs whose account: a member owns their history, and a
  Parent runs a Child's until the Child has control.
- Leaving one table out of `VACUUM INTO` would need a backup path of its own;
  backups stay on the family's own disks, and old snapshots roll over within
  a week.

## Alternatives rejected

- **Only the newest position, no history,** by default: a Parent can't see
  where a Child was a moment before the phone went off. It stays a setting.
- **30 days by default:** keeps more about a Child than most families need.
- **History left out of backups:** a special backup path for one table.
- **An admin may delete anyone's history:** an admin isn't a Parent of every
  member, and a Child with control decides for themselves.
- **History kept under a removed member's name,** as other modules keep
  shared items: a position is personal, not a shared item.
