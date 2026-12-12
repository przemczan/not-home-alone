# 0017: Free space alerts at twice the reserve and again at the reserve

The app checks free space on the data volume hourly and after each backup.
"Free space low" alerts admins when it falls under twice the upload reserve,
and again under the reserve itself, once each.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

Every upload is refused while free space on the data volume is under a
reserve, 2 GB by default, so the database, backups and updates keep room
([chat 0003](../../chat/decisions/0003-file-size-and-free-space-reserve.md)).
Snapshots live on the same filesystem ([0006](0006-update-rollback-with-files.md)).
Chat asked installation when admins hear of it. Alerts are platform
notification types ([notifications 0001](../../notifications/decisions/0001-notifications-domain.md)).

## Decision

- **Checked** hourly and after each backup.
- **"Free space low"** fires when free space falls under **twice the
  reserve** (4 GB by default), and again when it falls **under the reserve**,
  when uploads stop. Each alert says which line was crossed and how much
  space is left.
- **Once per line:** a line's alert fires again only after free space has
  recovered past that line.
- **Always shown:** Settings › Backups shows free space against the reserve
  ([0015](0015-backups-screen.md)).
- **Delivery:** a platform notification type for admins only, delivered by
  notifications like "Backup failed" ([0016](0016-backup-alerts.md)).

## Reasons

- The first alert comes while there is still room to act, before members see
  uploads refused.
- Two lines and no repeats can't flood an admin when the disk sits near the
  edge.

## Alternatives rejected

- **One alert only, at the reserve:** the admin hears only once uploads have
  already stopped.
- **No alert, Settings only:** an admin rarely opens Settings.
