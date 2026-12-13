import { createECDH, randomBytes } from "node:crypto";
import webPush from "web-push";
import { describe, expect, it } from "vitest";
import type { PushTarget } from "./push-sender.ts";
import { deriveVapidKeys } from "./vapid-keys.ts";
import { PUSH_TTL_SECONDS } from "./web-push-channel.ts";
import { WebPushSender, webPushOptions, webPushSubscription } from "./web-push-sender.ts";

function browserTarget(): PushTarget {
  return {
    endpoint: "https://fcm.googleapis.com/fcm/send/phone",
    p256dh: createECDH("prime256v1").generateKeys(),
    auth: randomBytes(16),
  };
}

// web-push builds the request it would send without reaching the push service.
describe("the request web-push sends for a push", () => {
  it("is encrypted as aes128gcm, signed with the derived VAPID keys, and kept 6 hours at high urgency", () => {
    const keys = deriveVapidKeys(randomBytes(32), "https://home.example");

    const request = webPush.generateRequestDetails(
      webPushSubscription(browserTarget()),
      JSON.stringify({ v: 1, title: "Hello" }),
      webPushOptions(keys, { ttlSeconds: PUSH_TTL_SECONDS, urgency: "high" }),
    );

    expect(request.endpoint).toBe("https://fcm.googleapis.com/fcm/send/phone");
    expect(request.headers).toMatchObject({
      TTL: 6 * 60 * 60,
      Urgency: "high",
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

    const result = await sender.send(browserTarget(), "{}", {
      ttlSeconds: PUSH_TTL_SECONDS,
      urgency: "high",
    });

    expect(result).toMatchObject({ outcome: "failed", status: null });
  });
});
