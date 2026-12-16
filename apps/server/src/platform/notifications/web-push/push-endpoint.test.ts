import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FakeHostResolver, PUBLIC_TEST_ADDRESS } from "../../../test-support/fake-host-resolver.ts";
import {
  checkPushSubscription,
  isAllowedPushEndpoint,
  pushAddressesOf,
  type PushSubscriptionKind,
} from "./push-endpoint.ts";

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

const kinds: readonly PushSubscriptionKind[] = ["browser", "mobile-app"];

/** A resolver where `ntfy.example` has a public address and `inside.example` a private one too. */
function resolver(): FakeHostResolver {
  const fake = new FakeHostResolver();
  fake.answer("inside.example", [PUBLIC_TEST_ADDRESS, { address: "192.168.1.20", family: 4 }]);
  fake.answer("gone.example", new Error("ENOTFOUND"));
  return fake;
}

describe("checkPushSubscription", () => {
  it.each(kinds)(
    "accepts a %s's subscription on a listed host with a P-256 key and a 16-byte secret, decoded",
    async (kind) => {
      const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
      expect(await checkPushSubscription(subscription(endpoint), kind, resolver())).toEqual({
        ok: true,
        subscription: { endpoint, p256dh, auth },
      });
    },
  );

  it("accepts the app's subscription at a distributor whose every address is public", async () => {
    const endpoint = "https://ntfy.example/upAbC?up=1";
    expect(await checkPushSubscription(subscription(endpoint), "mobile-app", resolver())).toEqual({
      ok: true,
      subscription: { endpoint, p256dh, auth },
    });
  });

  // The Play build's embedded FCM distributor registers through Play services and answers an FCM
  // Web Push endpoint, which is on the list (docs/mobile-app/spec.md#push).
  it.each([
    "https://fcm.googleapis.com/fcm/send/dQw4:APA91b",
    "https://fcm.googleapis.com/wp/dQw4:APA91b",
  ])(
    "accepts the app's subscription at the embedded FCM distributor's %s, resolving nothing",
    async (endpoint) => {
      const fake = resolver();
      expect(await checkPushSubscription(subscription(endpoint), "mobile-app", fake)).toEqual({
        ok: true,
        subscription: { endpoint, p256dh, auth },
      });
      expect(fake.lookedUp).toEqual([]);
    },
  );

  it("refuses a browser's subscription off the list, resolving nothing", async () => {
    const fake = resolver();
    expect(
      await checkPushSubscription(subscription("https://ntfy.example/upAbC"), "browser", fake),
    ).toEqual({ ok: false, refusal: "service-not-allowed" });
    expect(fake.lookedUp).toEqual([]);
  });

  it.each([
    ["a host with one private address", "https://inside.example/up"],
    ["a host that doesn't resolve", "https://gone.example/up"],
    ["a private address", "https://10.0.0.5/up"],
    ["a loopback address", "https://127.0.0.1/up"],
    ["an IPv6 loopback address", "https://[::1]/up"],
    ["an IPv4-mapped private address", "https://[::ffff:192.168.1.1]/up"],
    ["a user in the URL", "https://user@ntfy.example/up"],
    ["a user and password in the URL", "https://user:secret@ntfy.example/up"],
    ["a port other than https's", "https://ntfy.example:8443/up"],
    ["http", "http://ntfy.example/up"],
  ])("refuses the app's subscription at %s", async (_case, endpoint) => {
    for (const kind of kinds) {
      expect(await checkPushSubscription(subscription(endpoint), kind, resolver()), kind).toEqual({
        ok: false,
        refusal: "service-not-allowed",
      });
    }
  });

  it("refuses a host not allowed before looking at the keys", async () => {
    expect(
      await checkPushSubscription(
        subscription("https://push.example.com/abc", { auth: randomBytes(3) }),
        "browser",
        resolver(),
      ),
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
  ])("refuses %s as invalid keys", async (_case, keys) => {
    for (const [kind, endpoint] of [
      ["browser", "https://fcm.googleapis.com/fcm/send/abc"],
      ["mobile-app", "https://ntfy.example/up"],
    ] as const) {
      expect(
        await checkPushSubscription(subscription(endpoint, keys), kind, resolver()),
        kind,
      ).toEqual({ ok: false, refusal: "invalid-keys" });
    }
  });
});

describe("pushAddressesOf", () => {
  it("answers a listed host's addresses, whatever they are, for either kind", async () => {
    const fake = resolver();
    const internal = [{ address: "10.1.2.3", family: 4 }] as const;
    fake.answer("fcm.googleapis.com", internal);

    for (const kind of kinds) {
      expect(await pushAddressesOf("https://fcm.googleapis.com/fcm/send/a", kind, fake)).toEqual(
        internal,
      );
    }
  });

  it("answers an app's distributor's addresses while every one is public", async () => {
    expect(await pushAddressesOf("https://ntfy.example/up", "mobile-app", resolver())).toEqual([
      PUBLIC_TEST_ADDRESS,
    ]);
  });

  it("answers null once the distributor's host resolves to a private address", async () => {
    const fake = resolver();
    fake.answer("ntfy.example", [{ address: "10.0.0.7", family: 4 }]);

    expect(await pushAddressesOf("https://ntfy.example/up", "mobile-app", fake)).toBeNull();
  });

  it("answers null for a browser's endpoint off the list", async () => {
    expect(await pushAddressesOf("https://ntfy.example/up", "browser", resolver())).toBeNull();
  });
});
