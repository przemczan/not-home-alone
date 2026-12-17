import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { pino } from "pino";
import { PUSH_PAYLOAD_MAX_BYTES, pushPayloadSchema } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { FakePushSender } from "../../../test-support/fake-push-sender.ts";
import { migratedDatabase } from "../../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../../family.ts";
import type { DeliveredNotification } from "../notification-channel.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import { NotificationTextRenderer } from "../notification-text.ts";
import type { RegisteredNotificationType } from "../notification-types.ts";
import { SendQueue } from "../send-queue.ts";
import type { PushSubscriptionKind } from "./push-endpoint.ts";
import type { PushResult } from "./push-sender.ts";
import { PushSubscriptions } from "./push-subscriptions.ts";
import { topicOf } from "./push-topic.ts";
import {
  PUSH_BODY_MAX_LENGTH,
  PUSH_TITLE_MAX_LENGTH,
  PUSH_TTL_SECONDS,
  WebPushChannel,
} from "./web-push-channel.ts";
import { PUSH_QUEUE_CONCURRENCY, PUSH_QUEUE_LIMIT } from "./web-push-platform.ts";

const adminReset: RegisteredNotificationType = {
  type: "admin-reset",
  moduleKey: null,
  namespace: "notifications",
  offersEmail: true,
  declaration: {
    name: "admin-reset",
    titleKey: "admin-reset.title",
    bodyKey: "admin-reset.body",
    audience: "admins",
  },
};

const titleOnly: RegisteredNotificationType = {
  type: "chores.chore-done",
  moduleKey: "chores",
  namespace: "notifications",
  offersEmail: true,
  declaration: { name: "chore-done", titleKey: "admin-reset.title", audience: "members" },
};

function recipient(
  memberId: string,
  options: Partial<Pick<NotificationRecipient, "language" | "disabled">> = {},
): NotificationRecipient {
  return {
    memberId,
    role: "parent",
    isAdmin: true,
    language: options.language ?? "en",
    disabled: options.disabled ?? false,
    timeZone: "UTC",
    email: null,
  };
}

function endpointOf(device: string): string {
  return `https://fcm.googleapis.com/fcm/send/${device}`;
}

/** Text whose JSON is the longest it can be: each control character escapes to six bytes. */
function longestText(length: number): string {
  return "\u0001".repeat(length);
}

function setup(
  texts: Pick<NotificationTextRenderer, "render"> = new NotificationTextRenderer("en"),
) {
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
  const queue = new SendQueue({
    name: "push",
    logger,
    concurrency: PUSH_QUEUE_CONCURRENCY,
    limit: PUSH_QUEUE_LIMIT,
  });
  const channel = new WebPushChannel({
    subscriptions,
    sender,
    texts,
    queue,
    clock,
    logger,
  });
  const subscribe = (
    memberId: string,
    device: string,
    kind: PushSubscriptionKind = "browser",
  ): void => {
    subscriptions.upsertForSession(memberId, `session-${device}`, kind, {
      endpoint: endpointOf(device),
      p256dh: createECDH("prime256v1").generateKeys(),
      auth: randomBytes(16),
    });
  };
  const notification = (
    member: NotificationRecipient,
    options: Partial<Pick<DeliveredNotification, "type" | "itemId" | "link" | "params">> = {},
  ): DeliveredNotification => ({
    id: randomUUID(),
    familyId,
    recipient: member,
    type: options.type ?? adminReset,
    itemId: options.itemId ?? null,
    params: options.params ?? { adminName: "Ola" },
    link: options.link === undefined ? "/settings/audit-log" : options.link,
    createdAt: clock.now(),
  });
  /** Sends a batch and waits for its pushes. */
  const send = async (batch: readonly DeliveredNotification[]): Promise<void> => {
    channel.send(batch);
    await queue.idle();
  };
  return { channel, clock, lines, notification, queue, send, sender, subscribe, subscriptions };
}

describe("WebPushChannel", () => {
  it("is the web-push channel", () => {
    expect(setup().channel.key).toBe("web-push");
  });

  it("sends each device of the recipient the notification, rendered in their language", async () => {
    const { notification, send, sender, subscribe } = setup();
    const ola = recipient("ola", { language: "pl" });
    subscribe("ola", "phone");
    subscribe("ola", "laptop");
    const sent = notification(ola);

    await send([sent]);

    const payload = {
      v: 1,
      id: sent.id,
      namespace: "notifications",
      title: "Zresetowano konto administratora",
      body: "Hasło i drugi składnik konta Ola zresetowano z serwera. Jeśli to nie było zaplanowane, sprawdź dziennik zdarzeń.",
      link: "/settings/audit-log",
      tag: sent.id,
    };
    const delivery = { ttlSeconds: 21_600, urgency: "high", topic: topicOf(sent.id) };
    expect(PUSH_TTL_SECONDS).toBe(21_600);
    expect(sender.sent.toSorted((a, b) => a.endpoint.localeCompare(b.endpoint))).toEqual([
      { endpoint: endpointOf("laptop"), payload, delivery },
      { endpoint: endpointOf("phone"), payload, delivery },
    ]);
  });

  it("renders each recipient's push in their own language", async () => {
    const { notification, send, sender, subscribe } = setup();
    subscribe("ola", "ola-phone");
    subscribe("ben", "ben-phone");

    await send([
      notification(recipient("ola", { language: "pl" })),
      notification(recipient("ben", { language: "en" })),
    ]);

    expect(sender.sent.toSorted((a, b) => a.endpoint.localeCompare(b.endpoint))).toEqual([
      expect.objectContaining({
        endpoint: endpointOf("ben-phone"),
        payload: expect.objectContaining({ title: "An admin was reset" }),
      }),
      expect.objectContaining({
        endpoint: endpointOf("ola-phone"),
        payload: expect.objectContaining({ title: "Zresetowano konto administratora" }),
      }),
    ]);
  });

  it("sends nothing to a disabled member, nor to a member with no subscription", async () => {
    const { notification, send, sender, subscribe } = setup();
    subscribe("gran", "gran-phone");
    subscribe("ola", "ola-phone");

    await send([
      notification(recipient("gran", { disabled: true })),
      notification(recipient("ben")),
      notification(recipient("ola")),
    ]);

    expect(sender.sent.map((push) => push.endpoint)).toEqual([endpointOf("ola-phone")]);
  });

  it("tags a push about an item by its namespace and item, and links to the list without a link", async () => {
    const { notification, send, sender, subscribe } = setup();
    subscribe("ola", "phone");

    await send([
      notification(recipient("ola"), { type: titleOnly, itemId: "chore-1", link: null }),
    ]);

    expect(sender.sent[0]?.payload).toMatchObject({
      title: "An admin was reset",
      body: "",
      link: "/notifications",
      tag: "notifications:chore-1",
    });
  });

  it("marks when a push was sent", async () => {
    const { clock, notification, send, subscribe, subscriptions } = setup();
    subscribe("ola", "phone");
    clock.advance({ minutes: 3 });

    await send([notification(recipient("ola"))]);

    expect(subscriptions.findForSession("session-phone")?.lastSentAt).toEqual(clock.now());
  });

  it.each([404, 410])(
    "deletes a subscription its push service answers %i for, as gone",
    async (status) => {
      const { lines, notification, send, sender, subscribe, subscriptions } = setup();
      subscribe("ola", "gone");
      subscribe("ola", "kept");
      sender.answer(endpointOf("gone"), { outcome: "gone", status });

      await send([notification(recipient("ola"))]);

      expect(subscriptions.findForSession("session-gone")).toBeUndefined();
      expect(subscriptions.findForSession("session-kept")).toBeDefined();
      expect(lines).toEqual([expect.objectContaining({ level: 30, status })]);
    },
  );

  it("logs a push the service refuses at warn, keeping the subscription", async () => {
    const { lines, notification, send, sender, subscribe, subscriptions } = setup();
    subscribe("ola", "phone");
    sender.answer(endpointOf("phone"), { outcome: "failed", status: 500, reason: "Server error" });
    const sent = notification(recipient("ola"));

    await send([sent]);

    const kept = subscriptions.findForSession("session-phone");
    expect(kept?.lastSentAt).toBeNull();
    expect(lines).toEqual([
      expect.objectContaining({
        level: 40,
        subscriptionId: kept?.id,
        notificationId: sent.id,
        status: 500,
        reason: "Server error",
      }),
    ]);
  });

  it("goes on with the other devices when a send throws", async () => {
    const { lines, notification, send, sender, subscribe, subscriptions } = setup();
    subscribe("ola", "broken");
    subscribe("ola", "phone");
    subscribe("ben", "ben-phone");
    sender.answer(endpointOf("broken"), new Error("The network is down"));

    await send([notification(recipient("ola")), notification(recipient("ben"))]);

    expect(sender.sent.map((push) => push.endpoint).toSorted()).toEqual(
      [endpointOf("broken"), endpointOf("phone"), endpointOf("ben-phone")].toSorted(),
    );
    expect(subscriptions.findForSession("session-broken")).toBeDefined();
    expect(subscriptions.findForSession("session-phone")?.lastSentAt).not.toBeNull();
    expect(subscriptions.findForSession("session-ben-phone")?.lastSentAt).not.toBeNull();
    expect(lines).toEqual([
      expect.objectContaining({
        level: 50,
        err: expect.objectContaining({ message: "The network is down" }),
      }),
    ]);
  });

  it("answers at once, before the push service does", async () => {
    const { channel, notification, queue, sender, subscribe, subscriptions } = setup();
    subscribe("ola", "phone");
    const answer = Promise.withResolvers<PushResult>();
    sender.send = async (target, payload, delivery) => {
      const parsed: unknown = JSON.parse(payload);
      sender.sent.push({ endpoint: target.endpoint, payload: parsed, delivery });
      return answer.promise;
    };

    expect(channel.send([notification(recipient("ola"))])).toBeUndefined();
    expect(sender.sent).toHaveLength(1);
    expect(subscriptions.findForSession("session-phone")?.lastSentAt).toBeNull();

    answer.resolve({ outcome: "sent" });
    await queue.idle();
    expect(subscriptions.findForSession("session-phone")?.lastSentAt).not.toBeNull();
  });

  it("sends the app's devices the same push as a browser's, its topic from the tag", async () => {
    const { notification, send, sender, subscribe } = setup();
    subscribe("ola", "laptop");
    subscribe("ola", "app", "mobile-app");

    await send([notification(recipient("ola"), { type: titleOnly, itemId: "chore-1" })]);

    const [browser, app] = sender.sent.toSorted((a, b) => b.endpoint.localeCompare(a.endpoint));
    expect(app?.endpoint).toBe(endpointOf("app"));
    expect(app?.payload).toEqual(browser?.payload);
    expect(pushPayloadSchema.parse(app?.payload)).toMatchObject({
      namespace: "notifications",
      tag: "notifications:chore-1",
    });
    expect(app?.delivery.topic).toBe(topicOf("notifications:chore-1"));
    expect(app?.delivery.topic).toHaveLength(32);
  });

  it("cuts a long title to 120 and a long body to 240 characters", async () => {
    const { notification, send, sender, subscribe } = setup();
    subscribe("ola", "phone");

    await send([notification(recipient("ola"), { params: { adminName: "x".repeat(400) } })]);

    const payload = pushPayloadSchema.parse(sender.sent[0]?.payload);
    expect(PUSH_TITLE_MAX_LENGTH).toBe(120);
    expect(PUSH_BODY_MAX_LENGTH).toBe(240);
    expect(Array.from(payload.body)).toHaveLength(PUSH_BODY_MAX_LENGTH);
    expect(payload.body.endsWith("…")).toBe(true);
  });

  it("keeps the encoded payload under its limit with the longest title and body", async () => {
    const { notification, send, sender, subscribe } = setup({
      render: () => ({
        title: longestText(PUSH_TITLE_MAX_LENGTH),
        body: longestText(PUSH_BODY_MAX_LENGTH),
      }),
    });
    subscribe("ola", "phone");

    await send([
      notification(recipient("ola"), {
        type: titleOnly,
        itemId: randomUUID(),
        link: `/shopping-list/lists/${randomUUID()}/items/${randomUUID()}`,
      }),
    ]);

    const encoded = Buffer.byteLength(JSON.stringify(sender.sent[0]?.payload), "utf8");
    expect(encoded).toBeGreaterThan(2 * (PUSH_TITLE_MAX_LENGTH + PUSH_BODY_MAX_LENGTH));
    expect(encoded).toBeLessThan(PUSH_PAYLOAD_MAX_BYTES);
  });
});
