import type { Permission } from "@nothomealone/contracts";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { silentLogger } from "../../test-support/test-app.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import type { Logger } from "../logger.ts";
import type { ModuleNotificationType } from "../modules/module-definition.ts";
import {
  allowEveryChannel,
  type DeliveredNotification,
  type NotificationChannel,
  type NotificationGate,
} from "./notification-channel.ts";
import { NotificationDelivery } from "./notification-delivery.ts";
import type { NotificationRecipient, NotificationRequest } from "./notification-recipients.ts";
import { NotificationTypeRegistry } from "./notification-types.ts";

const MODULE_KEY = "chores";
const FAMILY_ID = "family-1";

const parent = recipient("parent-1", "parent");
const admin = recipient("admin-1", "parent", true);
const child = recipient("child-1", "child");
const otherChild = recipient("child-2", "child");
const everyone = [parent, admin, child, otherChild];
const everyoneIds = everyone.map((member) => member.memberId);

function recipient(
  memberId: string,
  role: NotificationRecipient["role"],
  isAdmin = false,
): NotificationRecipient {
  return { memberId, role, isAdmin, language: "en", disabled: false, timeZone: "UTC", email: null };
}

/** Only the owner of an item whose id starts with `private-<memberId>` sees it. */
const choreAssigned: ModuleNotificationType = {
  name: "chore-assigned",
  titleKey: "notifications.choreAssigned.title",
  bodyKey: "notifications.choreAssigned.body",
  audience: "members",
  itemVisibleTo: (itemId, member) =>
    !itemId.startsWith("private-") || itemId === `private-${member.memberId}`,
};

const backupFailed: ModuleNotificationType = {
  name: "backup-failed",
  titleKey: "backupFailed.title",
  audience: "admins",
};

const familyNews: ModuleNotificationType = {
  name: "family-news",
  titleKey: "familyNews.title",
  audience: "members",
};

class RecordingChannel implements NotificationChannel {
  readonly key: string;
  readonly batches: (readonly DeliveredNotification[])[] = [];

  constructor(key: string) {
    this.key = key;
  }

  send(batch: readonly DeliveredNotification[]): void {
    this.batches.push(batch);
  }

  /** The members the channel got a notification for, over every batch. */
  memberIds(): readonly string[] {
    return this.batches.flat().map((notification) => notification.recipient.memberId);
  }
}

class FakeModuleAccess implements ModuleAccess {
  on = true;
  readonly permissions = new Map<string, Permission>();

  isOn(moduleKey: string): boolean {
    return moduleKey === MODULE_KEY && this.on;
  }

  permissionFor(member: { readonly memberId: string }, moduleKey: string): Permission {
    if (moduleKey !== MODULE_KEY) throw new Error(`Asked of another module, ${moduleKey}`);
    return this.permissions.get(member.memberId) ?? "view";
  }
}

interface Setup {
  readonly delivery: NotificationDelivery;
  readonly moduleAccess: FakeModuleAccess;
  readonly clock: FakeClock;
}

function setup(
  options: {
    readonly channels?: readonly NotificationChannel[];
    readonly gate?: NotificationGate;
    readonly logger?: Logger;
  } = {},
): Setup {
  const moduleAccess = new FakeModuleAccess();
  const clock = new FakeClock();
  const delivery = new NotificationDelivery({
    familyId: FAMILY_ID,
    clock,
    types: new NotificationTypeRegistry(
      [{ key: MODULE_KEY, notificationTypes: [choreAssigned] }],
      [backupFailed, familyNews],
    ),
    moduleAccess,
    recipients: {
      find: (memberIds) => everyone.filter((member) => memberIds.includes(member.memberId)),
      admins: () => everyone.filter((member) => member.isAdmin),
    },
    gate: options.gate ?? allowEveryChannel,
    channels: options.channels ?? [],
    logger: options.logger ?? silentLogger,
  });
  return { delivery, moduleAccess, clock };
}

function toMembers(
  memberIds: readonly string[],
  request: Partial<NotificationRequest> = {},
): NotificationRequest {
  return {
    type: `${MODULE_KEY}.${choreAssigned.name}`,
    recipients: { kind: "members", memberIds },
    ...request,
  };
}

describe("NotificationDelivery", () => {
  it("sends each requested member one notification of the type, with its item, params and link", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery, clock } = setup({ channels: [inApp] });

    await delivery.deliver(
      toMembers([parent.memberId, child.memberId], {
        itemId: "chore-1",
        params: { chore: "Dishes", count: 2 },
        link: "/chores/chore-1",
      }),
    );

    expect(inApp.batches).toHaveLength(1);
    expect(inApp.batches[0]).toEqual(
      [parent, child].map((member) => ({
        id: expect.any(String),
        familyId: FAMILY_ID,
        recipient: member,
        type: {
          type: "chores.chore-assigned",
          moduleKey: MODULE_KEY,
          namespace: MODULE_KEY,
          offersEmail: true,
          declaration: choreAssigned,
        },
        itemId: "chore-1",
        params: { chore: "Dishes", count: 2 },
        link: "/chores/chore-1",
        createdAt: clock.now(),
      })),
    );
  });

  it("delivers nothing while the module is switched off", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery, moduleAccess } = setup({ channels: [inApp] });
    moduleAccess.on = false;

    await delivery.deliver(toMembers(everyoneIds));

    expect(inApp.batches).toEqual([]);
  });

  it("leaves out only the member whose permission on the module is none", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery, moduleAccess } = setup({ channels: [inApp] });
    moduleAccess.permissions.set(child.memberId, "none");

    await delivery.deliver(toMembers(everyoneIds));

    expect(inApp.memberIds()).toEqual([parent.memberId, admin.memberId, otherChild.memberId]);
  });

  it("sends an admins type only to admins, whatever members are asked for, skipping the module gate", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery, moduleAccess } = setup({ channels: [inApp] });
    moduleAccess.on = false;

    await delivery.deliver({ type: backupFailed.name, recipients: { kind: "admins" } });
    await delivery.deliver({
      type: backupFailed.name,
      recipients: { kind: "members", memberIds: everyoneIds },
    });

    expect(inApp.memberIds()).toEqual([admin.memberId, admin.memberId]);
    expect(inApp.batches.flat().map((notification) => notification.type.moduleKey)).toEqual([
      null,
      null,
    ]);
  });

  it("sends a platform members type to those members while a module is off", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery, moduleAccess } = setup({ channels: [inApp] });
    moduleAccess.on = false;

    await delivery.deliver({
      type: familyNews.name,
      recipients: { kind: "members", memberIds: [child.memberId] },
    });

    expect(inApp.memberIds()).toEqual([child.memberId]);
    expect(inApp.batches[0]?.[0]?.type.namespace).toBe("notifications");
  });

  it("leaves out the members the type's itemVisibleTo hides the item from", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery } = setup({ channels: [inApp] });

    await delivery.deliver(toMembers(everyoneIds, { itemId: `private-${child.memberId}` }));
    await delivery.deliver(toMembers(everyoneIds, { itemId: "shared-chore" }));

    expect(inApp.batches.map((batch) => batch.map((each) => each.recipient.memberId))).toEqual([
      [child.memberId],
      everyoneIds,
    ]);
  });

  it("sends nothing to a member the recipients don't know, such as a removed one", async () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery } = setup({ channels: [inApp] });

    await delivery.deliver(toMembers(["removed-member"]));

    expect(inApp.batches).toEqual([]);
  });

  it("sends each channel what its gate allows, through the same pipeline", async () => {
    const inApp = new RecordingChannel("in-app");
    const push = new RecordingChannel("web-push");
    const questions: string[] = [];
    const gate: NotificationGate = {
      allows: ({ recipient: member, channel, type, at }) => {
        questions.push(`${channel}:${member.memberId}:${type.type}:${at.toISOString()}`);
        // Quiet hours for the child: push held back, the in-app list still filled.
        return !(channel === "web-push" && member.memberId === child.memberId);
      },
    };
    const { delivery, clock } = setup({ channels: [inApp, push], gate });

    await delivery.deliver(toMembers([parent.memberId, child.memberId]));

    expect(inApp.memberIds()).toEqual([parent.memberId, child.memberId]);
    expect(push.memberIds()).toEqual([parent.memberId]);
    const at = clock.now().toISOString();
    expect(questions.toSorted()).toEqual(
      [
        `in-app:${parent.memberId}:chores.chore-assigned:${at}`,
        `in-app:${child.memberId}:chores.chore-assigned:${at}`,
        `web-push:${parent.memberId}:chores.chore-assigned:${at}`,
        `web-push:${child.memberId}:chores.chore-assigned:${at}`,
      ].toSorted(),
    );
  });

  it("calls no channel its gate allows nobody through", async () => {
    const inApp = new RecordingChannel("in-app");
    const push = new RecordingChannel("web-push");
    const { delivery } = setup({
      channels: [inApp, push],
      gate: { allows: ({ channel }) => channel === "in-app" },
    });

    await delivery.deliver(toMembers([parent.memberId]));

    expect(inApp.batches).toHaveLength(1);
    expect(push.batches).toEqual([]);
  });

  it("gives every channel the same notification id for a recipient", async () => {
    const inApp = new RecordingChannel("in-app");
    const push = new RecordingChannel("web-push");
    const { delivery } = setup({ channels: [inApp, push] });

    await delivery.deliver(toMembers([parent.memberId, child.memberId]));

    const idsOf = (channel: RecordingChannel) =>
      channel.batches
        .flat()
        .map((notification) => [notification.recipient.memberId, notification.id]);
    expect(idsOf(push)).toEqual(idsOf(inApp));
    const ids = inApp.batches.flat().map((notification) => notification.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("logs a channel that throws or rejects, and still sends the others theirs", async () => {
    const lines: string[] = [];
    const logger = pino({ level: "error" }, { write: (line: string) => lines.push(line) });
    const throwing: NotificationChannel = {
      key: "throwing",
      send: () => {
        throw new Error("The channel broke");
      },
    };
    const rejecting: NotificationChannel = {
      key: "rejecting",
      send: async () => Promise.reject(new Error("The push service is down")),
    };
    const inApp = new RecordingChannel("in-app");
    const last = new RecordingChannel("last");
    const { delivery } = setup({ channels: [throwing, inApp, rejecting, last], logger });

    await expect(delivery.deliver(toMembers([parent.memberId]))).resolves.toBeUndefined();

    expect(inApp.memberIds()).toEqual([parent.memberId]);
    expect(last.memberIds()).toEqual([parent.memberId]);
    const logged = lines.map((line): unknown => {
      const entry: unknown = JSON.parse(line);
      return entry;
    });
    expect(logged).toEqual([
      expect.objectContaining({
        level: 50,
        channel: "throwing",
        type: "chores.chore-assigned",
        err: expect.objectContaining({ message: "The channel broke" }),
      }),
      expect.objectContaining({
        level: 50,
        channel: "rejecting",
        type: "chores.chore-assigned",
        err: expect.objectContaining({ message: "The push service is down" }),
      }),
    ]);
  });

  it("logs a gate that throws for one channel, and still sends the others", async () => {
    const lines: string[] = [];
    const logger = pino({ level: "error" }, { write: (line: string) => lines.push(line) });
    const inApp = new RecordingChannel("in-app");
    const push = new RecordingChannel("web-push");
    const { delivery } = setup({
      channels: [inApp, push],
      gate: {
        allows: ({ channel }) => {
          if (channel === "web-push") throw new Error("The settings can't be read");
          return true;
        },
      },
      logger,
    });

    await delivery.deliver(toMembers([parent.memberId]));

    expect(inApp.memberIds()).toEqual([parent.memberId]);
    expect(push.batches).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("web-push");
  });

  it("throws at once for a type nobody declares, sending nothing", () => {
    const inApp = new RecordingChannel("in-app");
    const { delivery } = setup({ channels: [inApp] });

    expect(() =>
      delivery.deliver(toMembers([parent.memberId], { type: "chores.unknown" })),
    ).toThrow(/chores\.unknown/);
    // A module's type without its prefix is not the module's type.
    expect(() =>
      delivery.deliver(toMembers([parent.memberId], { type: choreAssigned.name })),
    ).toThrow(/chore-assigned/);
    expect(inApp.batches).toEqual([]);
  });

  it.each(["https://elsewhere.example/x", "//elsewhere.example", "/\\elsewhere.example", "chores"])(
    "throws at once for the link %s, which is not an app path",
    (link) => {
      const inApp = new RecordingChannel("in-app");
      const { delivery } = setup({ channels: [inApp] });

      expect(() => delivery.deliver(toMembers([parent.memberId], { link }))).toThrow(/app path/);
      expect(inApp.batches).toEqual([]);
    },
  );
});
