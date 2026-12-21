# 0021: Timestamp migration tags, and one head snapshot after a merge

New migrations get a timestamp tag, so two branches can't make the same one
and a merge never renumbers a tag. After a branch merges main, the branch's
migrations keep their tags and SQL, and drizzle-kit's snapshots are rebuilt as
one head snapshot.

- **Status:** agreed, 2026-12-21, in [Migration tags that can't collide between branches, and a valid snapshot chain after a merge](/tasks/700e0f64-9fa0-46c5-ae79-2319c62513b8).
  It adds to [0002](0002-sqlite-database.md). The procedure is in
  [migrations.md](../migrations.md).

## Context

- drizzle-kit named migrations `NNNN_name`, by the journal's next index. Two
  branches that each added a migration made the same number, and the second
  to land renamed its migration: commit `e59c22e8` moved an unreleased branch
  migration from 0057 to 0058 and rebuilt its snapshots by hand. On
  2026-12-21 that kind of rename broke an update: a database from a beta built
  on a branch whose location migrations were renumbered when main was merged
  in ran `0060_location` again on 1.25.0, and the rollback was refused. The
  migration guard now refuses such an update (`d1b16a98`).
- `migrate.ts` applies migrations in the journal's `idx` order and records
  each by its `tag` in `schema_migrations`. The restore check and the update
  guard compare sets of tags (`migration-tags.ts`). No code reads the number
  in a tag. Of `drizzle/meta/`, a release ships only `_journal.json`, never the
  snapshots (`scripts/release/stage.ts`).
- drizzle-kit keeps `meta/<prefix>_snapshot.json` as the schema it diffs
  against. Each snapshot has an `id` and the `prevId` of the one before.

## Decision

- **Tag formats.** Tags `0000` to `0063` keep the legacy form `^\d{4}_`. Every
  new migration gets `^\d{14}_`: `migrations.prefix: "timestamp"` in
  `apps/server/drizzle.config.ts` writes the UTC time as `YYYYMMDDHHMMSS`, such
  as `20261221163110_branch_table`. Its snapshot is
  `meta/20261221163110_snapshot.json`.
- **Order comes from `idx`,** never from the tag. Both forms mix in one
  journal: `0063_place_icon` is `idx` 63 and the first timestamp tag is 64.
- **A tag that has run anywhere never changes,** and neither does its SQL: a
  release, a beta or a test instance. Main's journal entries keep their `idx`
  and `when`.
- **When a branch merges main,** only the branch's own unreleased journal
  entries change: their `idx` follows main's, and their `when` is raised to
  follow main's. Their tags and SQL don't change. The branch's snapshots are
  deleted, and one head snapshot of the merged schema is generated in their
  place ([migrations.md](../migrations.md#after-merging-main-into-a-branch)).
- **Always `--name <snake_name>`,** so a tag says what it does.
- **`db:check`** (`pnpm --filter @nothomealone/server db:check`) runs
  `drizzle-kit check`. It isn't in CI yet: that and the check against renamed
  released migrations are
  [CI fails when a released migration is renamed, renumbered or changed](/tasks/dcd41bfb-43c5-4761-9c94-f1f89522d2b7).

## What drizzle-kit 0.31.11 does

Tried on 2026-12-21 against a copy of `drizzle/`, with a table added on a
branch and a table added on main 3 seconds later, the common case where main's
migration is the newer one.

- **On main as it was:** `drizzle-kit check` printed `Everything's fine 🐶🔥`
  and exited 0. `generate` printed `No schema changes, nothing to migrate 😴`.
- **A new migration** with the prefix was `20261221163110_branch_table.sql`,
  with `meta/20261221163110_snapshot.json`, `idx` 64 and `prevId` equal to
  `0063_snapshot.json`'s `id`. The time was UTC (`date -u` said 163109).
- **The merge** (main's entries, then the branch's with `idx` 65): `check`
  found the two snapshots sharing a `prevId` and exited 1:

  ```text
  [.../20261221163110_snapshot.json, .../20261221163113_snapshot.json] are pointing to a parent snapshot: .../20261221163110_snapshot.json/snapshot.json which is a collision.
  Warning: 20261221163110_branch_table (idx: 65, when: 1797870670610) follows 20261221163113_main_table (idx: 64, when: 1797870673297) in the journal, but its timestamp is not greater. If the earlier entry has already been applied, the migrator will skip this entry. Journal timestamps must strictly increase in entry order.
  ```

  The "parent" it names is the first child, not the parent. The warning is
  about drizzle's own migrator, which this project doesn't use, but it stays
  in every later `check` until the branch's `when` follows main's.
- **Rechaining the branch's snapshots fails.** With the branch's snapshot
  holding the merged schema and its `prevId` pointing at main's last `id`,
  `check` said `Everything's fine`, yet `generate` wrote the branch's
  `CREATE TABLE` again. `generate` diffs against the snapshot whose **file
  name sorts last** (`prepareOutFolder` sorts `meta/`), not the last by
  `idx`. Main's newer snapshot sorts after the branch's, so it's the one used.
- **One head snapshot works.** With the branch's snapshot deleted,
  `generate --name tmp` wrote exactly the branch's `CREATE TABLE` and a
  snapshot that sorts last, with `prevId` main's last `id`. With `tmp.sql` and
  its journal entry deleted, and the branch's `when` raised, `check` said
  `Everything's fine 🐶🔥` with no warning and exited 0. `generate` said
  `No schema changes, nothing to migrate 😴`.

## Reasons

- A tag made from the time can't be made again by another branch, so a merge
  never has to rename one. That keeps every database's `schema_migrations`
  matching the journal.
- Only the journal's `idx` decides order, so the legacy and new forms need no
  code change and no migration of `schema_migrations`.
- Snapshots are drizzle-kit's diff base and never ship. Only the one that
  sorts last matters to `generate`, and a fresh one always sorts last,
  whichever side's migration is newer.
- `check` catches a merge that skipped the procedure: two snapshots with one
  `prevId` exit 1.

## Alternatives rejected

- **Renumbering on merge:** it changes a tag that may have run on a test
  instance or a beta, which caused the 2026-12-21 failure.
- **Hand-picked number ranges per branch:** someone has to hand them out,
  they still collide by mistake, and `idx` would no longer match the number.
- **A custom tag scheme outside drizzle-kit:** a script to keep in step with
  drizzle-kit's journal and snapshots, for what one setting does.
- **`prefix: "unix"`:** it works the same, but `20261221163110` is easier to
  read than `1797870670`.
- **Rechaining each branch snapshot by `prevId`:** `check` passes, but
  `generate` diffs against main's snapshot whenever main's is newer, as above.
- **Renaming the branch's snapshot files to sort last:** a snapshot's name
  would no longer be its tag's prefix, only the last one would hold a schema
  that's still right, and every later merge would rename them again. One head
  snapshot gives `generate` the same thing with fewer steps.

## Consequences

- After a merge, the branch's migrations have no snapshot of their own, and
  main gains a head snapshot whose name matches no tag. `generate` and `check`
  need nothing more. `drizzle-kit drop` finds a snapshot by its tag's prefix,
  so it can't drop such a migration: remove a migration by hand instead, and
  only one that hasn't run anywhere.
