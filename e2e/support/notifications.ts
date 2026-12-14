import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, type Page } from "@playwright/test";
import { dataDirectory } from "./instance.ts";

/** A notification to seed, as the in-app channel stores it. */
export interface SeededNotification {
  readonly type: string;
  readonly moduleKey: string | null;
  readonly namespace: string;
  readonly titleKey: string;
  readonly bodyKey?: string | undefined;
  readonly params?: Readonly<Record<string, string | number>> | undefined;
  readonly link?: string | undefined;
  /** How long before now it was sent, so the seeded rows keep their order. */
  readonly minutesAgo: number;
}

/** The signed-in member's id, as the server gives it. */
async function memberIdOf(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session: unknown = await response.json();
  if (
    typeof session === "object" &&
    session !== null &&
    "member" in session &&
    typeof session.member === "object" &&
    session.member !== null &&
    "id" in session.member &&
    typeof session.member.id === "string"
  ) {
    return session.member.id;
  }
  throw new Error("The session names no signed-in member");
}

/**
 * Seeds notifications for the page's member straight into the server's database, unread: no
 * notification type is sent by anything a test can do yet. The server reads them on its next
 * request, but sends no live event for them, so open or reload the page afterwards.
 */
export async function seedNotifications(
  page: Page,
  notifications: readonly SeededNotification[],
): Promise<void> {
  const memberId = await memberIdOf(page);
  const database = new DatabaseSync(join(dataDirectory(), "db", "nothomealone.sqlite"));
  try {
    // The server holds the database open in WAL mode; wait for its writes rather than fail.
    database.exec("PRAGMA busy_timeout = 5000");
    const member = database.prepare("SELECT family_id FROM members WHERE id = ?").get(memberId);
    const familyId = member?.["family_id"];
    if (typeof familyId !== "string") throw new Error("The member has no family");
    const insert = database.prepare(
      `INSERT INTO notifications
         (id, family_id, member_id, type, module_key, item_id, namespace, title_key, body_key,
          params, link, created_at, read_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL)`,
    );
    const now = Date.now();
    for (const notification of notifications) {
      insert.run(
        randomUUID(),
        familyId,
        memberId,
        notification.type,
        notification.moduleKey,
        notification.namespace,
        notification.titleKey,
        notification.bodyKey ?? null,
        JSON.stringify(notification.params ?? {}),
        notification.link ?? null,
        now - notification.minutesAgo * 60_000,
      );
    }
  } finally {
    database.close();
  }
}
