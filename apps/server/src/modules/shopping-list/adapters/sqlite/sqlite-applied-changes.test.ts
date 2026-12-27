import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import { shoppingListModule } from "../../index.ts";
import { SqliteAppliedChanges } from "./sqlite-applied-changes.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

interface Members {
  readonly familyId: string;
  readonly memberId: string;
  readonly otherId: string;
}

/** A new family with two members, their rows inserted directly. */
function family({ sqlite }: Database, username: string): Members {
  const rows = { familyId: randomUUID(), memberId: randomUUID(), otherId: randomUUID() };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, 1);
  const member = sqlite.prepare(
    "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, 1, 'red')",
  );
  member.run(rows.memberId, rows.familyId, username);
  member.run(rows.otherId, rows.familyId, `${username}-other`);
  return rows;
}

function rowCount({ sqlite }: Database, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(
        "SELECT count(*) AS n FROM shopping_applied_changes WHERE family_id = ?",
      )
      .get(familyId)?.n ?? 0
  );
}

describe("the applied changes", () => {
  it("are each member's own, in their family", () => {
    const opened = openDatabase();
    const ours = family(opened, "ours");
    const theirs = family(opened, "theirs");
    const applied = new SqliteAppliedChanges(opened.db);
    const changeId = randomUUID();

    applied.record(ours.familyId, ours.memberId, changeId, new Date());

    expect(applied.wasApplied(ours.familyId, ours.memberId, changeId)).toBe(true);
    expect(applied.wasApplied(ours.familyId, ours.otherId, changeId)).toBe(false);
    expect(applied.wasApplied(theirs.familyId, ours.memberId, changeId)).toBe(false);
    expect(applied.wasApplied(ours.familyId, ours.memberId, randomUUID())).toBe(false);
  });

  it("forget the family's changes applied more than 30 days before the one recorded", () => {
    const opened = openDatabase();
    const ours = family(opened, "ours");
    const theirs = family(opened, "theirs");
    const applied = new SqliteAppliedChanges(opened.db);
    const clock = new FakeClock();
    const [old, edge, theirOld] = [randomUUID(), randomUUID(), randomUUID()];

    applied.record(ours.familyId, ours.memberId, old, clock.now());
    applied.record(theirs.familyId, theirs.memberId, theirOld, clock.now());
    clock.advance({ ms: 1 });
    applied.record(ours.familyId, ours.otherId, edge, clock.now());
    clock.advance({ days: 30 });
    applied.record(ours.familyId, ours.memberId, randomUUID(), clock.now());

    expect(applied.wasApplied(ours.familyId, ours.memberId, old)).toBe(false);
    expect(applied.wasApplied(ours.familyId, ours.otherId, edge)).toBe(true);
    expect(applied.wasApplied(theirs.familyId, theirs.memberId, theirOld)).toBe(true);
    expect(rowCount(opened, ours.familyId)).toBe(2);
  });

  it("go with the module's data of the family alone", async () => {
    const opened = openDatabase();
    const ours = family(opened, "ours");
    const theirs = family(opened, "theirs");
    const applied = new SqliteAppliedChanges(opened.db);
    for (const { familyId, memberId } of [ours, theirs]) {
      applied.record(familyId, memberId, randomUUID(), new Date());
    }
    const storage = await temporaryFileStorage(opened);
    onTestFinished(() => storage.close());
    const definition = shoppingListModule({
      database: opened,
      transactions: new Transactions(opened.sqlite),
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      uploads: new UploadClaims(new FakeClock()),
      media: unusedMedia,
      email: unusedEmail,
      notifications: {
        notify: async () => undefined,
        withdraw: () => undefined,
        markRead: () => undefined,
      },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      connections: { thatMayKnowWhoIsHome: () => [] },
      ...unusedWebhookPorts,
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
      audit: { record: () => undefined },
      instanceOrigin: "http://localhost:3000",
      mapsFolder: unusedMapsFolder,
      diskSpace: unusedDiskSpace,
      outgoingFetch: unusedOutgoingFetch,
      seals: unusedSeals,
      madeThrough: noMadeThrough,
      release: "0.0.0-test",
      logger: silentLogger,
      modules: { isOn: () => true },
      links: unusedLinks,
      familyPosts: unusedFamilyPosts,
      appPush: unusedAppPush,
      appSessions: unusedAppSessions,
      members: {
        find: () => undefined,
        list: () => [],
        parents: () => [],
        permissionFor: () => "none",
      },
    });

    opened.db.transaction((tx) => definition.deleteData({ tx, familyId: ours.familyId }));

    expect(rowCount(opened, ours.familyId)).toBe(0);
    expect(rowCount(opened, theirs.familyId)).toBe(1);
  });
});
