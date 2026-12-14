import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkPushSubscription, isAllowedPushEndpoint } from "./push-endpoint.ts";

const p256dh = createECDH("prime256v1").generateKeys();
const auth = randomBytes(16);

function subscription(
  endpoint: string,
  keys: { readonly p256dh?: Buffer; readonly auth?: Buffer } = {},
) {
  return {
    endpoint,
    keys: {
      p256dh: (keys.p256dh ?? p256dh).toString("base64url"),
      auth: (keys.auth ?? auth).toString("base64url"),
    },
  };
}

describe("isAllowedPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGx",
    "https://api.push.apple.com/3/device/abc",
    "https://wns2-db5p.notify.windows.com/w/?token=abc",
    "https://a.b.push.apple.com/deeper",
    "https://FCM.GoogleAPIs.com/fcm/send/abc",
    "https://fcm.googleapis.com:443/fcm/send/abc",
  ])("allows %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ["http on an allowed host", "http://fcm.googleapis.com/fcm/send/abc"],
    ["another host", "https://push.example.com/abc"],
    ["a subdomain of an exact host", "https://evil.fcm.googleapis.com/abc"],
    ["the bare parent of a wildcard host", "https://push.apple.com/abc"],
    ["the bare parent of mozilla's", "https://push.services.mozilla.com/abc"],
    ["a look-alike suffix", "https://fcm.googleapis.com.evil.example/abc"],
    ["a look-alike of a wildcard host", "https://web.push.apple.com.evil.example/abc"],
    ["a host only ending in the same letters", "https://evilpush.apple.com/abc"],
    ["another look-alike", "https://evilnotify.windows.com/abc"],
    ["a port", "https://fcm.googleapis.com:8443/fcm/send/abc"],
    ["a user", "https://user@fcm.googleapis.com/fcm/send/abc"],
    ["a user and password", "https://user:secret@fcm.googleapis.com/fcm/send/abc"],
    ["an allowed host after userinfo", "https://fcm.googleapis.com@evil.example/abc"],
    ["an IP address", "https://127.0.0.1/abc"],
    ["not a URL", "fcm.googleapis.com/fcm/send/abc"],
    ["another scheme", "wss://fcm.googleapis.com/fcm/send/abc"],
  ])("refuses %s", (_case, endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});

describe("checkPushSubscription", () => {
  it("accepts a subscription on an allowed host with a P-256 key and a 16-byte secret, decoded", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(checkPushSubscription(subscription(endpoint))).toEqual({
      ok: true,
      subscription: { endpoint, p256dh, auth },
    });
  });

  it("refuses a host not allowed before looking at the keys", () => {
    expect(
      checkPushSubscription(subscription("https://push.example.com/abc", { auth: randomBytes(3) })),
    ).toEqual({ ok: false, refusal: "service-not-allowed" });
  });

  it.each([
    ["a compressed public key", { p256dh: Buffer.concat([Buffer.from([0x02]), randomBytes(32)]) }],
    ["a 64-byte public key", { p256dh: p256dh.subarray(1) }],
    ["a 66-byte public key", { p256dh: Buffer.concat([p256dh, Buffer.from([0])]) }],
    [
      "a 65-byte public key not starting 0x04",
      { p256dh: Buffer.concat([Buffer.from([0x05]), p256dh.subarray(1)]) },
    ],
    ["a 15-byte secret", { auth: randomBytes(15) }],
    ["a 17-byte secret", { auth: randomBytes(17) }],
    ["an empty secret", { auth: Buffer.alloc(0) }],
  ])("refuses %s as invalid keys", (_case, keys) => {
    expect(
      checkPushSubscription(subscription("https://fcm.googleapis.com/fcm/send/abc", keys)),
    ).toEqual({ ok: false, refusal: "invalid-keys" });
  });
});
