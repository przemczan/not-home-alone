import { join } from "node:path";
import { ReleaseRefusal, readReleaseFile, releaseFileNames } from "@nothomealone/update-helper";
import {
  appliedMigrationTags,
  journalTags,
  migrationTags,
  unknownMigrationTags,
} from "../database/migration-tags.ts";
import type { Sqlite } from "../database/open.ts";

/** Where a release tarball holds the server's migration journal, under its top folder. */
const RELEASE_JOURNAL_PATH = "server/drizzle/meta/_journal.json";
/** A journal lists one short entry per migration; anything near this is not one. */
const MAX_JOURNAL_BYTES = 1024 * 1024;

/**
 * The running release takes the pre-update backup and restores it on a rollback, and the restore
 * check refuses a database with tags it doesn't know. Refuses, as `rollback-unsafe`, a database
 * this release's own journal doesn't hold, before anything is downloaded or stopped.
 */
export function checkRollbackSafe(options: {
  readonly sqlite: Sqlite;
  readonly migrationsFolder: string;
  readonly fromVersion: string;
}): void {
  const unknown = unknownMigrationTags(
    appliedMigrationTags(options.sqlite),
    migrationTags(options.migrationsFolder),
  );
  if (unknown.length === 0) return;
  throw new ReleaseRefusal(
    "rollback-unsafe",
    `${options.fromVersion} couldn't restore its own backup of this database, which has migration ${unknown.join(", ")} it doesn't know; the update wasn't started`,
  );
}

/**
 * Refuses, as `migrations-missing`, a new release whose journal lacks a tag the database has: it
 * would run a renumbered migration again, or miss one.
 */
export function checkNewReleaseKnowsDatabase(options: {
  readonly sqlite: Sqlite;
  readonly journal: string;
  readonly fromVersion: string;
  readonly toVersion: string;
}): void {
  const unknown = unknownMigrationTags(
    appliedMigrationTags(options.sqlite),
    journalTags(options.journal),
  );
  if (unknown.length === 0) return;
  throw new ReleaseRefusal(
    "migrations-missing",
    `${options.toVersion} doesn't know migration ${unknown.join(", ")} of this database, which ${options.fromVersion} runs; the update wasn't installed`,
  );
}

/** The new release's migration journal, read from its downloaded, verified tarball. */
export async function readReleaseJournal(options: {
  readonly downloadsFolder: string;
  readonly version: string;
  readonly architecture: string;
}): Promise<string> {
  const { tarball } = releaseFileNames(options.version, options.architecture);
  const contents = await readReleaseFile({
    tarball: join(options.downloadsFolder, tarball),
    topFolder: tarball.replace(/\.tar\.gz$/, ""),
    path: RELEASE_JOURNAL_PATH,
    maxBytes: MAX_JOURNAL_BYTES,
  });
  return contents.toString("utf8");
}
