# Database migrations

How to add a migration to the server's SQLite database, and what to do with
drizzle-kit's snapshots after merging main into a branch that has migrations
of its own. The rules are [0002](decisions/0002-sqlite-database.md) and
[0021](decisions/0021-migration-tags-and-snapshot-chain.md).

Everything lives in `apps/server/drizzle/`:

- `<tag>.sql`: one migration, run at start in its own transaction.
- `meta/_journal.json`: the migrations in the order they run (`idx`), each
  with its `tag`. A release ships it.
- `meta/<prefix>_snapshot.json`: the schema drizzle-kit diffs against, chained
  by `id` and `prevId`. Only drizzle-kit reads them, and a release doesn't
  ship them.

## Tags

- `0000_…` to `0063_…`: the legacy form, `^\d{4}_`. They stay as they are.
- New migrations: `^\d{14}_`, the UTC time they were generated, such as
  `20261221163110_branch_table`.

Order comes from the journal's `idx`, never from the tag. A database records
each migration it ran by its tag.

## Adding a migration

1. Change the schema: `apps/server/src/platform/database/schema.ts` or a
   module's `adapters/sqlite/schema.ts`. A migration only adds to what the
   previous release reads ([0002](decisions/0002-sqlite-database.md)).
2. Generate it, always with a name. The schema imports the contracts, so build
   them first:

   ```sh
   pnpm --filter @nothomealone/translations --filter @nothomealone/contracts build
   pnpm --filter @nothomealone/server db:generate --name add_place_icon
   ```

3. Read the new `.sql` file. Commit it with its journal entry and snapshot.
4. Check the chain:

   ```sh
   pnpm --filter @nothomealone/server db:check
   ```

   It says `Everything's fine 🐶🔥`.

Until a migration has run anywhere, you may delete it and generate it again:
delete its `.sql`, its snapshot and its journal entry. Don't use
`drizzle-kit drop`: after a merge a migration may have no snapshot of its own.

## A tag that has run never changes

Once a migration has run anywhere, a release, a beta or a test instance, its
tag and its SQL never change, and neither do main's journal entries. A later
change is a new migration. A renamed tag makes a database that ran it look
unknown to every release, and the migration guard refuses to update it.

`scripts/check-released-migrations.ts` enforces this. It compares the working
tree's journal and `.sql` files with every `v*` release tag reachable from
HEAD, and fails when a released migration's tag is gone or its SQL bytes
differ, or when a stable release's `idx` changed. A beta's `idx` may still move
when its branch merges, so only its tag and SQL count. It also fails a
migration after `0063_…` without a timestamp tag. The Release workflow runs it
before working out the versions, dry runs and betas too, and `pnpm lint` runs
it against whatever tags the clone has; with none it compares nothing. Only
tags reachable from HEAD count: a beta of a branch that never merged doesn't
bind main, and the migration guard refuses to update an instance that ran it.
The location betas' `0058_location`, `0059_location_hosted_map` and
`0060_calendar_place_links` became `0060_…` to `0062_…` when their branch
merged; the script lists them as known exceptions.

## After merging main into a branch

Do this when both main and the branch added migrations since the branch
started. Git then stops on `meta/_journal.json`, and the two sides' new
snapshots point at the same parent. If only one side added migrations, there's
nothing to do.

1. **Resolve `meta/_journal.json`.** Take main's entries first, exactly as main
   has them. Then add the branch's entries in their order:
   - keep each `tag` as it is;
   - renumber `idx` to follow main's last;
   - where `when` isn't greater than the entry before, set it to that entry's
     `when` plus 1. `db:check` warns about a journal whose `when` goes down.
2. **Keep every `.sql` file** of both sides as it is, and main's snapshots.
3. **Delete the branch's snapshots:** every snapshot main doesn't have,
   including a head snapshot from an earlier merge. These are the files this
   lists:

   ```sh
   git diff --name-only --diff-filter=A origin/main -- 'apps/server/drizzle/meta/*_snapshot.json'
   ```

4. **Generate the head snapshot** against the merged schema:

   ```sh
   pnpm --filter @nothomealone/server db:generate --name tmp
   ```

   Its `<timestamp>_tmp.sql` must do what the branch's migrations do together.
   If it does more or less, the merge of the schema or the branch's SQL is
   wrong: fix that, then start again from step 3.
5. **Keep only the snapshot.** Delete `<timestamp>_tmp.sql` and its journal
   entry, the last one. Keep `meta/<timestamp>_snapshot.json`: it sorts last,
   so it's the one `generate` diffs against.
6. **Check:**

   ```sh
   pnpm --filter @nothomealone/server db:check     # Everything's fine 🐶🔥
   pnpm --filter @nothomealone/server db:generate  # No schema changes, nothing to migrate 😴
   ```

   Then run the tests.

The branch's migrations now have no snapshot of their own, and the head
snapshot matches no tag. That's expected: `generate` diffs only against the
snapshot whose file name sorts last.
[0021](decisions/0021-migration-tags-and-snapshot-chain.md#what-drizzle-kit-0311-does)
explains why rechaining each snapshot doesn't work.

## A test instance from before timestamp tags

A test instance that ran a branch's `00NN_` migrations before they were
renumbered on a merge has tags no release knows. Reset its database once.
Timestamp tags don't need this.
