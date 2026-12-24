# 0028: An admin sets how many backups are kept

Settings › Backups sets how many backups of each kind are kept, from 1 to 30.
The next backup applies the change; saving deletes nothing.

- **Status:** agreed, 2026-12-24. Amends [0007](0007-backups.md), whose counts
  become the defaults, and [0015](0015-backups-screen.md).

## Context

The counts were fixed in code: 7 daily and manual snapshots together, 3
pre-update, 3 pre-restore, and 7 archives in the backup target. A family with a
small backup disk wants fewer archives, one with a big disk wants more.

## Decision

- **Four counts** in Settings › Backups on the web, for admins, one per pool.
  The pools stay as they were, and the old counts are the defaults.
- **From 1 to 30.** The newest of each kind is always kept.
- **The next backup prunes.** Saving a lower number deletes nothing.
- **Recent sign-in and an audit entry,** as for the other admin settings that
  can lose data.
- **The pre-migration database copy** isn't one of them: only the latest is
  kept.

## Reasons

- 0 would delete each backup as it is taken, and a pre-update one is what a
  rollback needs.
- 30 is a month of daily backups. The screen lists every kept snapshot and adds
  up its files, so a much longer list would be slow to load and to read.
- A number lowered by mistake can be put back until the next backup runs.

## Alternatives rejected

- **Pruning on save:** one typing mistake would delete backups at once.
- **Keeping by age, or daily, weekly and monthly ones:** more to explain, with
  no need for it yet.
