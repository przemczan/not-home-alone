import { createECDH, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { FakePushSender } from "../../test-support/fake-push-sender.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import { SessionEndedHook } from "../http/caller.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import { InAppChannel } from "./in-app-channel.ts";
import { createNotificationChannels } from "./notification-channels.ts";
import { NotificationDelivery } from "./notification-delivery.ts";
import type { NotificationRecipient } from "./notification-recipients.ts";
import { NotificationStore } from "./notification-store.ts";
import { NotificationTypeRegistry } from "./notification-types.ts";
import { ADMIN_RESET, platformNotificationTypes } from "./platform-notification-types.ts";
import type { PushSubscriptionKind } from "./web-push/push-endpoint.ts";
import { createWebPushPlatform } from "./web-push/web-push-platform.ts";

const CHORES = "chores";
const CHORE_ADDED = `${CHORES}.chore-added`;
/** 23:30 in Warsaw (CEST): inside 22:00–07:00. */
const LATE_EVENING = "2026-06-10T21:30:00.000Z";
/** 14:00 in Warsaw: outside 22:00–07:00. */
const AFTERNOON = "2026-06-10T12:00:00.000Z";

const ola = recipient("ola");
const bea = recipient("bea");

function recipient(memberId: string): NotificationRecipient {
  return {
    memberId,
    role: "parent",
    isAdmin: true,
    language: "en",
    disabled: false,
    timeZone: "Europe/Warsaw",
  };
}

/** A browser's endpoint on FCM, or the app's at a UnifiedPush distributor. */
function endpointOf(member: NotificationRecipient, kind: PushSubscriptionKind): string {
  return kind === "browser"
    ? `https://fcm.googleapis.com/fcm/send/${member.memberId}`
    : `https://ntfy.example/up-${member.memberId}`;
}

const everyModuleOn: ModuleAccess = { isOn: () => true, permissionFor: () => "edit" };

const databases: Database[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.sqlite.close();
});

/**
 * Delivery through the channels and the settings gate the server builds, to a fake push service,
 * each member's one device of `kind`.
 */
function setup(kind: PushSubscriptionKind) {
  const database = migratedDatabase();
  databases.push(database);
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock(AFTERNOON);
  const sender = new FakePushSender();
  const webPush = createWebPushPlatform({
    db: database.db,
    familyId,
    clock,
    secretKey: randomBytes(32),
    origin: "https://home.example",
    defaultLanguage: "en",
    sessionEnded: new SessionEndedHook(),
    activeSessionIds: { list: () => [] },
    sender,
    logger: silentLogger,
  });
  for (const member of [ola, bea]) {
    webPush.subscriptions.upsertForSession(member.memberId, `${member.memberId}-phone`, kind, {
      endpoint: endpointOf(member, kind),
      p256dh: createECDH("prime256v1").generateKeys(),
      auth: randomBytes(16),
    });
  }
  const channels = createNotificationChannels({ db: database.db, familyId, clock, webPush });
  /** The members pushed to so far, in order, once every queued push went out. */
  const pushedTo = async (): Promise<string[]> => {
    await webPush.idle();
    return sender.sent.map(
      (push) => (push.endpoint === endpointOf(ola, kind) ? ola : bea).memberId,
    );
  };
  const store = new NotificationStore({ db: database.db, familyId });
  const delivery = new NotificationDelivery({
    familyId,
    clock,
    types: new NotificationTypeRegistry(
      [
        {
          key: CHORES,
          notificationTypes: [{ name: "chore-added", titleKey: "t", audience: "members" }],
        },
      ],
      platformNotificationTypes,
    ),
    moduleAccess: everyModuleOn,
    recipients: {
      find: (memberIds) => [ola, bea].filter((member) => memberIds.includes(member.memberId)),
      admins: () => [ola, bea],
    },
    gate: channels.gate,
    channels: channels.channels(new InAppChannel(store, () => undefined)),
    logger: silentLogger,
  });
  const deliverChore = () =>
    delivery.deliver({
      type: CHORE_ADDED,
      recipients: { kind: "members", memberIds: [ola.memberId, bea.memberId] },
    });
  /** The member's stored notifications: their type and whether they are unread. */
  const inAppOf = (member: NotificationRecipient) =>
    store
      .page(member.memberId, [CHORES])
      .notifications.map((notification) => [notification.type, notification.readAt === null]);
  return { clock, pushedTo, settings: channels.settings, delivery, deliverChore, inAppOf };
}

// The app's push goes through the same channel and gate as a browser's (notifications 0008).
describe.each<PushSubscriptionKind>(["browser", "mobile-app"])(
  "delivery to a %s through members' settings",
  (kind) => {
    it("reaches both channels while the member changed nothing", async () => {
      const { pushedTo, deliverChore, inAppOf } = setup(kind);

      await deliverChore();

      expect(inAppOf(ola)).toEqual([[CHORE_ADDED, true]]);
      expect(await pushedTo()).toEqual([ola.memberId, bea.memberId]);
    });

    it("stores no in-app row for a type the member switched in-app off for, still pushing it", async () => {
      const { pushedTo, settings, deliverChore, inAppOf } = setup(kind);
      settings.setTypeChannels(ola.memberId, CHORE_ADDED, { inApp: false, push: true });

      await deliverChore();

      expect(inAppOf(ola)).toEqual([]);
      expect(inAppOf(bea)).toEqual([[CHORE_ADDED, true]]);
      expect(await pushedTo()).toEqual([ola.memberId, bea.memberId]);
    });

    it("pushes nothing for a type the member switched push off for", async () => {
      const { pushedTo, settings, deliverChore, inAppOf } = setup(kind);
      settings.setTypeChannels(ola.memberId, CHORE_ADDED, { inApp: true, push: false });

      await deliverChore();

      expect(await pushedTo()).toEqual([bea.memberId]);
      expect(inAppOf(ola)).toEqual([[CHORE_ADDED, true]]);
    });

    it("holds the push back during quiet hours, the in-app row still stored unread", async () => {
      const { clock, pushedTo, settings, deliverChore, inAppOf } = setup(kind);
      settings.setQuietHours(ola.memberId, {
        enabled: true,
        startMinute: 22 * 60,
        endMinute: 7 * 60,
      });
      clock.set(LATE_EVENING);

      await deliverChore();

      expect(await pushedTo()).toEqual([bea.memberId]);
      expect(inAppOf(ola)).toEqual([[CHORE_ADDED, true]]);
      expect(inAppOf(bea)).toEqual([[CHORE_ADDED, true]]);
    });

    it("pushes outside quiet hours, and never sends later what quiet hours held back", async () => {
      const { clock, pushedTo, settings, deliverChore } = setup(kind);
      settings.setQuietHours(ola.memberId, {
        enabled: true,
        startMinute: 22 * 60,
        endMinute: 7 * 60,
      });
      clock.set(LATE_EVENING);
      await deliverChore();

      clock.set("2026-06-11T12:00:00.000Z");
      await deliverChore();

      expect(await pushedTo()).toEqual([bea.memberId, ola.memberId, bea.memberId]);
    });

    it("holds an admin alert back by the admin's settings too", async () => {
      const { pushedTo, settings, delivery, inAppOf } = setup(kind);
      settings.setTypeChannels(ola.memberId, ADMIN_RESET, { inApp: false, push: false });

      await delivery.deliver({
        type: ADMIN_RESET,
        recipients: { kind: "admins" },
        params: { adminName: "Cyd" },
      });

      expect(await pushedTo()).toEqual([bea.memberId]);
      expect(inAppOf(ola)).toEqual([]);
      expect(inAppOf(bea)).toEqual([[ADMIN_RESET, true]]);
    });
  },
);
