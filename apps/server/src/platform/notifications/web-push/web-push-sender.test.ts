import { createECDH, randomBytes } from "node:crypto";
import webPush from "web-push";
import { describe, expect, it } from "vitest";
import { FakeHostResolver } from "../../../test-support/fake-host-resolver.ts";
import type { PushDelivery, PushTarget } from "./push-sender.ts";
import { topicOf } from "./push-topic.ts";
import { deriveVapidKeys } from "./vapid-keys.ts";
import { PUSH_TTL_SECONDS } from "./web-push-channel.ts";
import {
  pushResultOf,
  WebPushSender,
  webPushOptions,
  webPushSubscription,
} from "./web-push-sender.ts";

const delivery: PushDelivery = {
  ttlSeconds: PUSH_TTL_SECONDS,
  urgency: "high",
  topic: topicOf("chat:abc"),
};

function target(endpoint: string, kind: PushTarget["kind"]): PushTarget {
  return {
    endpoint,
    kind,
    p256dh: createECDH("prime256v1").generateKeys(),
    auth: randomBytes(16),
  };
}

function browserTarget(): PushTarget {
  return target("https://fcm.googleapis.com/fcm/send/phone", "browser");
}

// web-push builds the request it would send without reaching the push service.
describe("the request web-push sends for a push", () => {
  it("is encrypted as aes128gcm, signed with the derived VAPID keys, and kept 6 hours at high urgency", () => {
    const keys = deriveVapidKeys(randomBytes(32), "https://home.example");

    const request = webPush.generateRequestDetails(
      webPushSubscription(browserTarget()),
      JSON.stringify({ v: 1, title: "Hello" }),
      webPushOptions(keys, delivery),
    );

    expect(request.endpoint).toBe("https://fcm.googleapis.com/fcm/send/phone");
    expect(request.headers).toMatchObject({
      TTL: 6 * 60 * 60,
      Urgency: "high",
      Topic: delivery.topic,
      "Content-Encoding": "aes128gcm",
    });
    expect(request.headers["Authorization"]).toMatch(
      new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`, "u"),
    );
    expect(request.body.length).toBeGreaterThan(0);
  });
});

describe("WebPushSender", () => {
  it("answers failed, reaching no push service, when the origin can't be a VAPID subject", async () => {
    // As on a plain-http origin in development (docs/notifications/decisions/0005-web-push.md).
    const sender = new WebPushSender(deriveVapidKeys(randomBytes(32), "http://localhost:5173"));

    const result = await sender.send(browserTarget(), "{}", delivery);

    expect(result).toMatchObject({ outcome: "failed", status: null });
  });

  it("sends nowhere, resolving first, when an app's host resolves to a private address", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("ntfy.example", [{ address: "10.0.0.5", family: 4 }]);
    const sender = new WebPushSender(deriveVapidKeys(randomBytes(32), "https://home.example"), {
      resolver,
    });

    const result = await sender.send(
      target("https://ntfy.example/up-abc", "mobile-app"),
      "{}",
      delivery,
    );

    expect(result).toMatchObject({ outcome: "failed", status: null });
    expect(resolver.lookedUp).toEqual(["ntfy.example"]);
  });

  it("sends nowhere when a browser's host isn't a listed push service", async () => {
    const resolver = new FakeHostResolver();
    const sender = new WebPushSender(deriveVapidKeys(randomBytes(32), "https://home.example"), {
      resolver,
    });

    const result = await sender.send(
      target("https://ntfy.example/up-abc", "browser"),
      "{}",
      delivery,
    );

    expect(result).toMatchObject({ outcome: "failed", status: null });
    expect(resolver.lookedUp).toEqual([]);
  });

  it("answers failed when a listed host doesn't resolve", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("fcm.googleapis.com", new Error("ENOTFOUND"));
    const sender = new WebPushSender(deriveVapidKeys(randomBytes(32), "https://home.example"), {
      resolver,
    });

    const result = await sender.send(browserTarget(), "{}", delivery);

    expect(result).toMatchObject({ outcome: "failed", status: null });
  });
});

describe("pushResultOf", () => {
  it.each([200, 201, 202])("answers sent for %d", (status) => {
    expect(pushResultOf(status)).toEqual({ outcome: "sent" });
  });

  it.each([404, 410])("answers gone for %d, which deletes the subscription", (status) => {
    expect(pushResultOf(status)).toEqual({ outcome: "gone", status });
  });

  it.each([301, 302, 307, 308, 400, 429, 500])(
    "answers failed for %d, a redirect included, which is never followed",
    (status) => {
      expect(pushResultOf(status)).toMatchObject({ outcome: "failed", status });
    },
  );
});
