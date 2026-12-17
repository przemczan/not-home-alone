import { randomUUID } from "node:crypto";
import { NOTIFICATIONS_PAGE_SIZE } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { families } from "../database/schema.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { DeliveredNotification } from "./notification-channel.ts";
import type { NotificationRecipient } from "./notification-recipients.ts";
import { InvalidNotificationCursorError, NotificationStore } from "./notification-store.ts";
import type { RegisteredNotificationType } from "./notification-types.ts";

const CHORES = "chores";
const NOTES = "notes";
const SHOWN = [CHORES, NOTES];

const parent = recipient("parent-1");
const child = recipient("child-1");

function recipient(memberId: string): NotificationRecipient {
  return {
    memberId,
    role: "parent",
    isAdmin: false,
    language: "en",
    disabled: false,
    timeZone: "UTC",
    email: null,
  };
}

function moduleType(moduleKey: string): RegisteredNotificationType {
  return {
    type: `${moduleKey}.item-added`,
    moduleKey,
    namespace: moduleKey,
    offersEmail: true,
    declaration: {
      name: "item-added",
      titleKey: "notifications.itemAdded.title",
      bodyKey: "notifications.itemAdded.body",
      audience: "members",
    },
  };
}

const platformType: RegisteredNotificationType = {
  type: "backup-failed",
  moduleKey: null,
  namespace: "notifications",
  offersEmail: true,
  declaration: { name: "backup-failed", titleKey: "backupFailed.title", audience: "admins" },
};

interface Setup {
  readonly database: Database;
  readonly familyId: string;
  readonly store: NotificationStore;
  readonly clock: FakeClock;
  /** Stores one notification for the member at the clock's time, and answers its id. */
  add(
    member: NotificationRecipient,
    options?: {
      readonly type?: RegisteredNotificationType;
      readonly itemId?: string;
      readonly id?: string;
      readonly store?: NotificationStore;
      readonly familyId?: string;
    },
  ): string;
  /** Every row's id, of every family, oldest first. */
  allIds(): readonly string[];
}

function setup(): Setup {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const store = new NotificationStore({ db: database.db, familyId });
  const clock = new FakeClock();
  return {
    database,
    familyId,
    store,
    clock,
    add: (member, options = {}) => {
      const notification: DeliveredNotification = {
        id: options.id ?? randomUUID(),
        familyId: options.familyId ?? familyId,
        recipient: member,
        type: options.type ?? moduleType(CHORES),
        itemId: options.itemId ?? null,
        params: { name: "Milk", count: 2 },
        link: "/chores",
        createdAt: clock.now(),
      };
      (options.store ?? store).insert([notification]);
      return notification.id;
    },
    allIds: () =>
      database.sqlite
        .prepare<[], { id: string }>("SELECT id FROM notifications ORDER BY created_at, id")
        .all()
        .map((row) => row.id),
  };
}

/** Adds `count` notifications for the member a minute apart; answers their ids, newest first. */
function addMinutely(context: Setup, member: NotificationRecipient, count: number): string[] {
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.unshift(context.add(member));
    context.clock.advance({ minutes: 1 });
  }
  return ids;
}

function pageIds(
  store: NotificationStore,
  memberId: string,
  shown: readonly string[] = SHOWN,
): readonly string[] {
  return store.page(memberId, shown).notifications.map((notification) => notification.id);
}

describe("NotificationStore", () => {
  it("answers a stored notification as the API does", () => {
    const context = setup();
    const id = context.add(parent, { itemId: "item-1" });

    expect(context.store.page(parent.memberId, SHOWN)).toEqual({
      notifications: [
        {
          id,
          type: "chores.item-added",
          moduleKey: CHORES,
          itemId: "item-1",
          namespace: CHORES,
          titleKey: "notifications.itemAdded.title",
          bodyKey: "notifications.itemAdded.body",
          params: { name: "Milk", count: 2 },
          link: "/chores",
          createdAt: context.clock.now().toISOString(),
          readAt: null,
        },
      ],
      nextCursor: null,
    });
  });

  it("stores nothing for an empty batch", () => {
    const context = setup();

    context.store.insert([]);

    expect(context.allIds()).toEqual([]);
  });

  describe("paging", () => {
    it("pages the member's notifications newest first, a cursor at a time", () => {
      const context = setup();
      const ids = addMinutely(context, parent, 5);
      context.add(child);

      const first = context.store.page(parent.memberId, SHOWN, undefined, 2);
      expect(first.notifications.map((notification) => notification.id)).toEqual(ids.slice(0, 2));
      expect(first.nextCursor).not.toBeNull();

      const second = context.store.page(parent.memberId, SHOWN, first.nextCursor ?? "", 2);
      expect(second.notifications.map((notification) => notification.id)).toEqual(ids.slice(2, 4));

      const last = context.store.page(parent.memberId, SHOWN, second.nextCursor ?? "", 2);
      expect(last.notifications.map((notification) => notification.id)).toEqual(ids.slice(4));
      expect(last.nextCursor).toBeNull();
    });

    it("answers no cursor when the last page is exactly full", () => {
      const context = setup();
      addMinutely(context, parent, 2);

      expect(context.store.page(parent.memberId, SHOWN, undefined, 2).nextCursor).toBeNull();
    });

    it("holds NOTIFICATIONS_PAGE_SIZE notifications a page by default", () => {
      const context = setup();
      addMinutely(context, parent, NOTIFICATIONS_PAGE_SIZE + 1);

      const first = context.store.page(parent.memberId, SHOWN);

      expect(first.notifications).toHaveLength(NOTIFICATIONS_PAGE_SIZE);
      expect(
        context.store.page(parent.memberId, SHOWN, first.nextCursor ?? "").notifications,
      ).toHaveLength(1);
    });

    it("orders notifications sent at the same time by id, and pages through them without a gap", () => {
      const context = setup();
      // One delivery's batch, or a clock that stands still: every row at the same time.
      const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      for (const id of ids) context.add(parent, { id });
      const newestFirst = ids.toSorted().toReversed();

      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = context.store.page(parent.memberId, SHOWN, cursor, 2);
        seen.push(...page.notifications.map((notification) => notification.id));
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);

      expect(seen).toEqual(newestFirst);
    });

    it.each([
      ["not base64url JSON", "not a cursor!"],
      ["JSON of another shape", Buffer.from(JSON.stringify({ at: 1 })).toString("base64url")],
      [
        "a time that isn't a whole number",
        Buffer.from(JSON.stringify([1.5, "x"])).toString("base64url"),
      ],
      ["an id that isn't text", Buffer.from(JSON.stringify([1, 2])).toString("base64url")],
    ])("refuses a cursor that is %s", (_case, cursor) => {
      const context = setup();
      context.add(parent);

      expect(() => context.store.page(parent.memberId, SHOWN, cursor)).toThrow(
        InvalidNotificationCursorError,
      );
    });
  });

  it("counts the member's unread notifications", () => {
    const context = setup();
    const [newest] = addMinutely(context, parent, 3);
    context.add(child);

    expect(context.store.unreadCount(parent.memberId, SHOWN)).toBe(3);
    context.store.markRead(parent.memberId, newest ?? "", context.clock.now());
    expect(context.store.unreadCount(parent.memberId, SHOWN)).toBe(2);
    expect(context.store.unreadCount("nobody", SHOWN)).toBe(0);
  });

  it("leaves a hidden module's notifications out of the page and the count, and shows them again", () => {
    const context = setup();
    const chore = context.add(parent, { type: moduleType(CHORES) });
    context.clock.advance({ minutes: 1 });
    const note = context.add(parent, { type: moduleType(NOTES) });
    context.clock.advance({ minutes: 1 });
    const platform = context.add(parent, { type: platformType });

    expect(pageIds(context.store, parent.memberId, [CHORES])).toEqual([platform, chore]);
    expect(context.store.unreadCount(parent.memberId, [CHORES])).toBe(2);
    // No module shown: the platform's still are.
    expect(pageIds(context.store, parent.memberId, [])).toEqual([platform]);
    expect(context.store.unreadCount(parent.memberId, [])).toBe(1);

    expect(pageIds(context.store, parent.memberId, SHOWN)).toEqual([platform, note, chore]);
    expect(context.store.unreadCount(parent.memberId, SHOWN)).toBe(3);
  });

  describe("markRead", () => {
    it("marks the member's own notification read, keeping when it was first read", () => {
      const context = setup();
      const id = context.add(parent);
      const firstRead = context.clock.now();

      expect(context.store.markRead(parent.memberId, id, firstRead)).toBe(true);
      context.clock.advance({ minutes: 5 });
      expect(context.store.markRead(parent.memberId, id, context.clock.now())).toBe(true);

      expect(context.store.page(parent.memberId, SHOWN).notifications[0]?.readAt).toBe(
        firstRead.toISOString(),
      );
    });

    it("answers false for another member's notification and leaves it unread", () => {
      const context = setup();
      const childs = context.add(child);

      expect(context.store.markRead(parent.memberId, childs, context.clock.now())).toBe(false);
      expect(context.store.markRead(parent.memberId, randomUUID(), context.clock.now())).toBe(
        false,
      );

      expect(context.store.unreadCount(child.memberId, SHOWN)).toBe(1);
    });
  });

  it("marks read every unread notification sent at or before until, and answers how many", () => {
    const context = setup();
    const [newest, middle, oldest] = addMinutely(context, parent, 3);
    context.add(child);
    context.store.markRead(parent.memberId, oldest ?? "", context.clock.now());
    const until = new Date(context.clock.now().getTime() - 2 * 60_000);
    context.clock.advance({ minutes: 1 });

    expect(context.store.markAllRead(parent.memberId, SHOWN, until, context.clock.now())).toBe(1);

    const readAt = new Map(
      context.store
        .page(parent.memberId, SHOWN)
        .notifications.map((notification) => [notification.id, notification.readAt]),
    );
    expect(readAt.get(newest ?? "")).toBeNull();
    expect(readAt.get(middle ?? "")).toBe(context.clock.now().toISOString());
    expect(readAt.get(oldest ?? "")).not.toBe(context.clock.now().toISOString());
    expect(context.store.unreadCount(child.memberId, SHOWN)).toBe(1);
    expect(context.store.markAllRead(parent.memberId, SHOWN, until, context.clock.now())).toBe(0);
  });

  it("leaves a hidden module's notifications unread when marking all read", () => {
    const context = setup();
    const note = context.add(parent, { type: moduleType(NOTES) });
    context.add(parent, { type: moduleType(CHORES) });
    context.add(parent, { type: platformType });
    const now = context.clock.now();

    expect(context.store.markAllRead(parent.memberId, [CHORES], now, now)).toBe(2);

    expect(context.store.unreadCount(parent.memberId, SHOWN)).toBe(1);
    expect(context.store.page(parent.memberId, SHOWN).notifications).toContainEqual(
      expect.objectContaining({ id: note, readAt: null }),
    );
  });

  describe("markItemsRead", () => {
    it("marks only the member's unread notifications of those items and module, and answers how many", () => {
      const context = setup();
      const first = context.add(parent, { itemId: "item-1" });
      const second = context.add(parent, { itemId: "item-2" });
      const alreadyRead = context.add(parent, { itemId: "item-1" });
      context.store.markRead(parent.memberId, alreadyRead, context.clock.now());
      const otherItem = context.add(parent, { itemId: "item-3" });
      const otherModule = context.add(parent, { itemId: "item-1", type: moduleType(NOTES) });
      const childs = context.add(child, { itemId: "item-1" });
      const firstReadAt = context.clock.now();
      context.clock.advance({ minutes: 1 });
      const at = context.clock.now();

      expect(context.store.markItemsRead(parent.memberId, CHORES, ["item-1", "item-2"], at)).toBe(
        2,
      );

      const readAt = new Map(
        context.store
          .page(parent.memberId, SHOWN)
          .notifications.map((notification) => [notification.id, notification.readAt]),
      );
      expect(readAt.get(first)).toBe(at.toISOString());
      expect(readAt.get(second)).toBe(at.toISOString());
      expect(readAt.get(alreadyRead)).toBe(firstReadAt.toISOString());
      expect(readAt.get(otherItem)).toBeNull();
      expect(readAt.get(otherModule)).toBeNull();
      expect(context.store.page(child.memberId, SHOWN).notifications).toEqual([
        expect.objectContaining({ id: childs, readAt: null }),
      ]);
      expect(context.store.markItemsRead(parent.memberId, CHORES, ["item-1", "item-2"], at)).toBe(
        0,
      );
      expect(context.store.markItemsRead(parent.memberId, CHORES, [], at)).toBe(0);
    });
  });

  describe("withdraw", () => {
    it("deletes the item's notifications of every member, and answers who had any", () => {
      const context = setup();
      context.add(parent, { itemId: "item-1" });
      context.add(parent, { itemId: "item-1" });
      context.add(child, { itemId: "item-1" });
      const otherItem = context.add(parent, { itemId: "item-2" });
      const otherModule = context.add(parent, { itemId: "item-1", type: moduleType(NOTES) });

      const memberIds = context.store.withdraw({ moduleKey: CHORES, itemId: "item-1" });

      expect(memberIds.toSorted()).toEqual([child.memberId, parent.memberId].toSorted());
      expect(context.allIds().toSorted()).toEqual([otherItem, otherModule].toSorted());
    });

    it("deletes only the given members' notifications of the item", () => {
      const context = setup();
      context.add(parent, { itemId: "item-1" });
      const childs = context.add(child, { itemId: "item-1" });

      expect(
        context.store.withdraw({
          moduleKey: CHORES,
          itemId: "item-1",
          memberIds: [parent.memberId],
        }),
      ).toEqual([parent.memberId]);
      expect(context.allIds()).toEqual([childs]);
      expect(
        context.store.withdraw({ moduleKey: CHORES, itemId: "item-1", memberIds: ["nobody"] }),
      ).toEqual([]);
    });
  });

  it("deletes a member's notifications, and nobody else's", () => {
    const context = setup();
    context.add(parent);
    context.add(parent, { type: platformType });
    const childs = context.add(child);

    context.store.deleteForMember(context.database.db, context.familyId, parent.memberId);

    expect(context.allIds()).toEqual([childs]);
  });

  it("deletes a module's notifications, and no other module's or the platform's", () => {
    const context = setup();
    context.add(parent, { type: moduleType(CHORES) });
    context.add(child, { type: moduleType(CHORES) });
    const note = context.add(parent, { type: moduleType(NOTES) });
    const platform = context.add(parent, { type: platformType });

    context.store.deleteForModule(context.database.db, context.familyId, CHORES);

    expect(context.allIds().toSorted()).toEqual([note, platform].toSorted());
  });

  it("deletes the notifications sent before the cutoff, read or not, and answers how many", () => {
    const context = setup();
    const [, , read, unread] = addMinutely(context, parent, 4).toReversed();
    context.store.markRead(parent.memberId, read ?? "", context.clock.now());
    const cutoff = new Date(context.clock.now().getTime() - 2 * 60_000);

    expect(context.store.pruneOlderThan(cutoff)).toBe(2);

    expect(context.allIds()).toEqual([read, unread]);
    expect(context.store.pruneOlderThan(cutoff)).toBe(0);
  });

  it("never reads or changes another family's notifications", () => {
    const context = setup();
    const otherFamilyId = randomUUID();
    context.database.db.insert(families).values({ id: otherFamilyId, createdAt: new Date() }).run();
    const otherStore = new NotificationStore({ db: context.database.db, familyId: otherFamilyId });
    const ours = context.add(parent, { itemId: "item-1" });
    const theirs = [
      context.add(parent, { itemId: "item-1", store: otherStore, familyId: otherFamilyId }),
      context.add(parent, {
        itemId: "item-1",
        type: platformType,
        store: otherStore,
        familyId: otherFamilyId,
      }),
    ];
    const later = new Date(context.clock.now().getTime() + 60_000);

    expect(pageIds(context.store, parent.memberId)).toEqual([ours]);
    expect(context.store.unreadCount(parent.memberId, SHOWN)).toBe(1);
    expect(context.store.markRead(parent.memberId, theirs[0] ?? "", later)).toBe(false);
    expect(context.store.markAllRead(parent.memberId, SHOWN, later, later)).toBe(1);
    expect(context.store.withdraw({ moduleKey: CHORES, itemId: "item-1" })).toEqual([
      parent.memberId,
    ]);
    context.add(parent);
    context.store.deleteForMember(context.database.db, context.familyId, parent.memberId);
    context.add(parent);
    context.store.deleteForModule(context.database.db, context.familyId, CHORES);
    context.add(parent, { type: platformType });
    expect(context.store.pruneOlderThan(later)).toBe(1);

    expect(context.allIds().toSorted()).toEqual(theirs.toSorted());
    expect(otherStore.unreadCount(parent.memberId, SHOWN)).toBe(2);
  });
});
