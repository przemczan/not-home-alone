import { GIB, notificationsRoutes, type NotificationPage } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { buildTestApp, migratedDatabase, type TestApp } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function notificationsOf(family: Family, member: SignedInTestMember) {
  const response = await family.app.inject({
    method: "GET",
    url: notificationsRoutes.listNotifications.path,
    headers: { cookie: member.cookie },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<NotificationPage>().notifications;
}

/** The server started again on the family's database, its data volume nearly full. */
async function restartWithLowSpace(database: Database, family: Family): Promise<TestApp> {
  const restarted = await buildTestApp({
    database,
    files: family.files,
    // The family's clock, or the restarted server's chores end its sessions as long past.
    clock: family.clock,
    freeSpace: { availableBytes: () => Promise.resolve(1.5 * GIB) },
  });
  cleanups.push(() => restarted.close());
  return restarted;
}

describe("free space low", () => {
  it("alerts the admins, and no one else, when the server starts with low space", async () => {
    const database = migratedDatabase();
    cleanups.push(() => {
      database.sqlite.close();
    });
    const family = await makeFamily({ database });
    cleanups.push(() => family.close());
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });

    await restartWithLowSpace(database, family);

    await vi.waitFor(async () => {
      expect(await notificationsOf(family, admin)).toMatchObject([
        {
          type: "free-space-low",
          namespace: "notifications",
          titleKey: "free-space-low.title",
          params: { context: "reserve", free: 1.5, reserve: 2 },
          link: "/settings/files",
          readAt: null,
        },
      ]);
    });
    expect(await notificationsOf(family, parent)).toEqual([]);
  });
});
