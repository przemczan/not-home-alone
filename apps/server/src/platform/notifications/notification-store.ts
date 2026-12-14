import {
  NOTIFICATIONS_PAGE_SIZE,
  notificationSchema,
  type Notification,
  type NotificationPage,
} from "@nothomealone/contracts";
import { and, count, desc, eq, inArray, isNull, lt, lte, or, type SQL } from "drizzle-orm";
import type { Db } from "../database/open.ts";
import { notifications } from "../database/schema.ts";
import type { DeliveredNotification } from "./notification-channel.ts";
import type { NotificationWithdrawal } from "./notification-recipients.ts";

/** Thrown for a cursor this store never answered, so a client can't page from a made-up place. */
export class InvalidNotificationCursorError extends Error {
  override readonly name = "InvalidNotificationCursorError";
}

export interface NotificationStoreDependencies {
  readonly db: Db;
  /** The instance's family, whose notifications these are. */
  readonly familyId: string;
}

type NotificationRow = typeof notifications.$inferSelect;

/**
 * Members' in-app notifications in SQLite. Every read and change is of one member's own rows. The
 * list and the count take the modules the member may see now: a row of any other module is left
 * out, not deleted, so it shows again when the module does (docs/modules/decisions/0009-none-hides-the-module.md).
 */
export class NotificationStore {
  readonly #db: Db;
  readonly #familyId: string;

  constructor(dependencies: NotificationStoreDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
  }

  /** Stores one delivery's batch; one statement, so all of it or none. */
  insert(batch: readonly DeliveredNotification[]): void {
    if (batch.length === 0) return;
    this.#db
      .insert(notifications)
      .values(
        batch.map((notification) => ({
          id: notification.id,
          familyId: notification.familyId,
          memberId: notification.recipient.memberId,
          type: notification.type.type,
          moduleKey: notification.type.moduleKey,
          itemId: notification.itemId,
          namespace: notification.type.namespace,
          titleKey: notification.type.declaration.titleKey,
          bodyKey: notification.type.declaration.bodyKey ?? null,
          params: JSON.stringify(notification.params),
          link: notification.link,
          createdAt: notification.createdAt,
          readAt: null,
        })),
      )
      .run();
  }

  /** One page of the member's notifications, newest first, of the platform and `shownModuleKeys`. */
  page(
    memberId: string,
    shownModuleKeys: readonly string[],
    cursor?: string,
    pageSize = NOTIFICATIONS_PAGE_SIZE,
  ): NotificationPage {
    const conditions = [this.#shownTo(memberId, shownModuleKeys)];
    if (cursor !== undefined) conditions.push(olderThan(decodeCursor(cursor)));
    const rows = this.#db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(pageSize + 1)
      .all();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      notifications: page.map(notificationOf),
      nextCursor: rows.length > pageSize && last !== undefined ? encodeCursor(last) : null,
    };
  }

  /** How many of the member's notifications the list shows are unread. */
  unreadCount(memberId: string, shownModuleKeys: readonly string[]): number {
    const [row] = this.#db
      .select({ unread: count() })
      .from(notifications)
      .where(and(this.#shownTo(memberId, shownModuleKeys), isNull(notifications.readAt)))
      .all();
    return row?.unread ?? 0;
  }

  /**
   * Marks the member's notification read, keeping when it was first read; false when they have no
   * notification of that id.
   */
  markRead(memberId: string, notificationId: string, at: Date): boolean {
    const own = and(this.#ofMember(memberId), eq(notifications.id, notificationId));
    const exists = this.#db.select({ id: notifications.id }).from(notifications).where(own).get();
    if (exists === undefined) return false;
    this.#db
      .update(notifications)
      .set({ readAt: at })
      .where(and(own, isNull(notifications.readAt)))
      .run();
    return true;
  }

  /**
   * Marks read the member's unread notifications the list shows, of the platform and
   * `shownModuleKeys`, sent at or before `until`; answers how many. A hidden module's stay unread,
   * as the member hasn't seen them.
   */
  markAllRead(memberId: string, shownModuleKeys: readonly string[], until: Date, at: Date): number {
    return this.#db
      .update(notifications)
      .set({ readAt: at })
      .where(
        and(
          this.#shownTo(memberId, shownModuleKeys),
          isNull(notifications.readAt),
          lte(notifications.createdAt, until),
        ),
      )
      .run().changes;
  }

  /**
   * Marks read the member's unread notifications of the module's items, such as once they read
   * them in the module itself; answers how many.
   */
  markItemsRead(memberId: string, moduleKey: string, itemIds: readonly string[], at: Date): number {
    if (itemIds.length === 0) return 0;
    return this.#db
      .update(notifications)
      .set({ readAt: at })
      .where(
        and(
          this.#ofMember(memberId),
          eq(notifications.moduleKey, moduleKey),
          inArray(notifications.itemId, [...itemIds]),
          isNull(notifications.readAt),
        ),
      )
      .run().changes;
  }

  /** Deletes an item's notifications; answers the members who had any. */
  withdraw(withdrawal: NotificationWithdrawal): readonly string[] {
    const conditions = [
      eq(notifications.familyId, this.#familyId),
      eq(notifications.moduleKey, withdrawal.moduleKey),
      eq(notifications.itemId, withdrawal.itemId),
    ];
    if (withdrawal.memberIds !== undefined) {
      conditions.push(inArray(notifications.memberId, [...withdrawal.memberIds]));
    }
    const removed = this.#db
      .delete(notifications)
      .where(and(...conditions))
      .returning({ memberId: notifications.memberId })
      .all();
    return [...new Set(removed.map((row) => row.memberId))];
  }

  /** Deletes every notification of a removed member, in the removal's transaction. */
  deleteForMember(tx: Db, familyId: string, memberId: string): void {
    tx.delete(notifications)
      .where(and(eq(notifications.familyId, familyId), eq(notifications.memberId, memberId)))
      .run();
  }

  /** Deletes every notification of a module whose data is deleted, in that transaction. */
  deleteForModule(tx: Db, familyId: string, moduleKey: string): void {
    tx.delete(notifications)
      .where(and(eq(notifications.familyId, familyId), eq(notifications.moduleKey, moduleKey)))
      .run();
  }

  /** Deletes the notifications sent before `cutoff`, read or not; answers how many. */
  pruneOlderThan(cutoff: Date): number {
    return this.#db
      .delete(notifications)
      .where(and(eq(notifications.familyId, this.#familyId), lt(notifications.createdAt, cutoff)))
      .run().changes;
  }

  #ofMember(memberId: string): SQL {
    const own = and(
      eq(notifications.familyId, this.#familyId),
      eq(notifications.memberId, memberId),
    );
    if (own === undefined) throw new Error("A member condition came out empty");
    return own;
  }

  /** The member's rows of the platform and of the modules they may see now. */
  #shownTo(memberId: string, shownModuleKeys: readonly string[]): SQL {
    const shown =
      shownModuleKeys.length === 0
        ? isNull(notifications.moduleKey)
        : or(
            isNull(notifications.moduleKey),
            inArray(notifications.moduleKey, [...shownModuleKeys]),
          );
    const condition = and(this.#ofMember(memberId), shown);
    if (condition === undefined) throw new Error("A list condition came out empty");
    return condition;
  }
}

interface CursorPosition {
  readonly createdAt: number;
  readonly id: string;
}

function olderThan(position: CursorPosition): SQL {
  const createdAt = new Date(position.createdAt);
  const older = or(
    lt(notifications.createdAt, createdAt),
    and(eq(notifications.createdAt, createdAt), lt(notifications.id, position.id)),
  );
  if (older === undefined) throw new Error("A cursor condition came out empty");
  return older;
}

function encodeCursor(row: NotificationRow): string {
  return Buffer.from(JSON.stringify([row.createdAt.getTime(), row.id])).toString("base64url");
}

function decodeCursor(cursor: string): CursorPosition {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(decoded) && decoded.length === 2) {
      const [createdAt, id]: unknown[] = decoded;
      if (
        typeof createdAt === "number" &&
        Number.isSafeInteger(createdAt) &&
        typeof id === "string"
      ) {
        return { createdAt, id };
      }
    }
  } catch {
    // Not base64url JSON: as invalid as any other made-up cursor.
  }
  throw new InvalidNotificationCursorError("The cursor is not one this list answered");
}

/** A stored row as the API answers it, parsed again so a row no schema knows fails loudly. */
function notificationOf(row: NotificationRow): Notification {
  const params: unknown = JSON.parse(row.params);
  return notificationSchema.parse({
    id: row.id,
    type: row.type,
    moduleKey: row.moduleKey,
    itemId: row.itemId,
    namespace: row.namespace,
    titleKey: row.titleKey,
    bodyKey: row.bodyKey,
    params,
    link: row.link,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  });
}
