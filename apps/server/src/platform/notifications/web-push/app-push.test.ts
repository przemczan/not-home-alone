import { createECDH, randomBytes } from "node:crypto";
import { pushPayloadSchema } from "@nothomealone/contracts";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { FakePushSender } from "../../../test-support/fake-push-sender.ts";
import { migratedDatabase } from "../../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../../family.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import { NotificationTextRenderer } from "../notification-text.ts";
import { SendQueue } from "../send-queue.ts";
import { APP_PUSH_TTL_SECONDS, AppPush, type AppPushRequest } from "./app-push.ts";
import type { PushSubscriptionKind } from "./push-endpoint.ts";
import { PushSubscriptions } from "./push-subscriptions.ts";
import { topicOf } from "./push-topic.ts";

function recipient(
  memberId: string,
  options: Partial<Pick<NotificationRecipient, "language" | "disabled">> = {},
): NotificationRecipient {
  return {
    memberId,
    role: "child",
    isAdmin: false,
    language: options.language ?? "en",
    disabled: options.disabled ?? false,
    timeZone: "UTC",
    email: null,
  };
}

function endpointOf(device: string): string {
  return `https://fcm.googleapis.com/fcm/send/${device}`;
}

const locate = (memberId: string): AppPushRequest => ({
  memberId,
  namespace: "location",
  titleKey: "locate.push.title",
  params: { name: "Dad" },
  link: "/location",
  tag: "location:locate",
  action: "locate",
});

function setup(members: readonly NotificationRecipient[]) {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const lines: unknown[] = [];
  const logger = pino(
    { level: "info" },
    {
      write: (line: string) => {
        const entry: unknown = JSON.parse(line);
        lines.push(entry);
      },
    },
  );
  const subscriptions = new PushSubscriptions({ db: database.db, familyId, clock });
  const sender = new FakePushSender();
  const queue = new SendQueue({ name: "push", logger, concurrency: 4, limit: 100 });
  const appPush = new AppPush({
    recipients: {
      find: (memberIds) => members.filter((member) => memberIds.includes(member.memberId)),
    },
    subscriptions,
    sender,
    texts: new NotificationTextRenderer("en"),
    queue,
    clock,
    logger,
  });
  const subscribe = (memberId: string, device: string, kind: PushSubscriptionKind): void => {
    subscriptions.upsertForSession(memberId, `session-${device}`, kind, {
      endpoint: endpointOf(device),
      p256dh: createECDH("prime256v1").generateKeys(),
      auth: randomBytes(16),
    });
  };
  return { appPush, clock, lines, queue, sender, subscribe, subscriptions };
}

describe("AppPush", () => {
  it("pushes each of the member's app registrations, never a browser, in the member's language", async () => {
    const { appPush, queue, sender, subscribe } = setup([recipient("ola", { language: "pl" })]);
    subscribe("ola", "phone", "mobile-app");
    subscribe("ola", "tablet", "mobile-app");
    subscribe("ola", "laptop", "browser");

    expect(appPush.send(locate("ola"))).toBe(2);
    await queue.idle();

    const payload = {
      v: 1,
      id: expect.any(String),
      namespace: "location",
      title: "Dad pyta, gdzie jesteś",
      body: "",
      link: "/location",
      tag: "location:locate",
      action: "locate",
    };
    const delivery = { ttlSeconds: 120, urgency: "high", topic: topicOf("location:locate") };
    expect(APP_PUSH_TTL_SECONDS).toBe(120);
    expect(sender.sent.toSorted((a, b) => a.endpoint.localeCompare(b.endpoint))).toEqual([
      { endpoint: endpointOf("phone"), payload, delivery },
      { endpoint: endpointOf("tablet"), payload, delivery },
    ]);
    expect(pushPayloadSchema.safeParse(sender.sent[0]?.payload).success).toBe(true);
  });

  it("answers 0 and pushes nothing to a disabled member, one with only a browser, or an unknown one", async () => {
    const { appPush, queue, sender, subscribe } = setup([
      recipient("gran", { disabled: true }),
      recipient("ben"),
    ]);
    subscribe("gran", "gran-phone", "mobile-app");
    subscribe("ben", "ben-laptop", "browser");
    subscribe("gone", "gone-phone", "mobile-app");

    expect(appPush.send(locate("gran"))).toBe(0);
    expect(appPush.send(locate("ben"))).toBe(0);
    expect(appPush.send(locate("gone"))).toBe(0);
    await queue.idle();

    expect(sender.sent).toEqual([]);
  });

  it("marks a sent push, removes a gone registration and keeps a refused one, logging each", async () => {
    const { appPush, clock, lines, queue, sender, subscribe, subscriptions } = setup([
      recipient("ola"),
    ]);
    subscribe("ola", "sent", "mobile-app");
    subscribe("ola", "gone", "mobile-app");
    subscribe("ola", "refused", "mobile-app");
    sender.answer(endpointOf("gone"), { outcome: "gone", status: 410 });
    sender.answer(endpointOf("refused"), { outcome: "failed", status: 500, reason: "Down" });

    expect(appPush.send(locate("ola"))).toBe(3);
    await queue.idle();

    expect(subscriptions.findForSession("session-sent")?.lastSentAt).toEqual(clock.now());
    expect(subscriptions.findForSession("session-gone")).toBeUndefined();
    expect(subscriptions.findForSession("session-refused")?.lastSentAt).toBeNull();
    const tagged = { action: "locate", namespace: "location", memberId: "ola" };
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ level: 30, msg: "App push sent", ...tagged }),
        expect.objectContaining({ level: 30, msg: "App push gone", status: 410, ...tagged }),
        expect.objectContaining({
          level: 40,
          msg: "App push refused",
          status: 500,
          reason: "Down",
          ...tagged,
        }),
      ]),
    );
  });
});
