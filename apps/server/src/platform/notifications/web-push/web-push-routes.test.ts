import { createECDH, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  notificationSettingsRoutes,
  notificationsRoutes,
  problemMediaType,
  problemTypes,
  webPushRoutes,
  type NotificationPage,
  type ProblemType,
  type WebPush,
} from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  composedFixtureModule,
  FIXTURE_MODULE_KEY,
  NOTE_ADDED_NOTIFICATION,
  noteAddedNotification,
} from "../../../../test/fixture-module/index.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  sha256,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../modules.ts";
import { apiHeaders } from "../../../test-support/test-app.ts";
import { topicOf } from "./push-topic.ts";

const PUSH_URL = webPushRoutes.getWebPush.path;
const SUBSCRIPTION_URL = webPushRoutes.putPushSubscription.path;

/** The part of an OpenAPI document the test reads: each path's operations by method. */
const openApiPaths = z.object({
  paths: z.record(z.string(), z.record(z.string(), z.object({ operationId: z.string() }))),
});

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function setup(options: FamilyOptions = {}): Promise<Family> {
  const family = await makeFamily(options);
  families.push(family);
  return family;
}

function endpointOf(device: string): string {
  return `https://fcm.googleapis.com/fcm/send/${device}`;
}

/** A browser's subscription to the push service, as `PushSubscription.toJSON()` gives it. */
function browserSubscription(endpoint: string) {
  return {
    endpoint,
    expirationTime: null,
    keys: {
      p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
}

function send(
  family: Family,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  options: {
    readonly cookie?: string;
    /** The mobile app's bearer token, sent as the app sends it: without the web's own headers. */
    readonly bearer?: string;
    readonly payload?: object;
  } = {},
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers:
      options.bearer === undefined
        ? { ...apiHeaders, ...(options.cookie === undefined ? {} : { cookie: options.cookie }) }
        : { authorization: `Bearer ${options.bearer}` },
    remoteAddress: family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

async function getPush(family: Family, cookie: string): Promise<WebPush> {
  const response = await family.app.inject({ method: "GET", url: PUSH_URL, headers: { cookie } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<WebPush>();
}

async function subscribe(family: Family, cookie: string, device: string): Promise<void> {
  const response = await send(family, "PUT", SUBSCRIPTION_URL, {
    cookie,
    payload: browserSubscription(endpointOf(device)),
  });
  expect(response.statusCode, response.body).toBe(204);
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

/** Signs `username` in once more, on another device; answers the session's cookie and token. */
async function signInAgain(
  family: Family,
  username: string,
  sharedDevice = false,
): Promise<{ readonly cookie: string; readonly token: string }> {
  const response = await send(family, "POST", "/api/v1/session", {
    payload: { username, password: MEMBER_PASSWORD, sharedDevice },
  });
  expect(response.statusCode, response.body).toBe(200);
  const token = sessionTokenOf(response) ?? "";
  return { cookie: sessionCookieHeader(token), token };
}

function sessionIdOf(family: Family, token: string): string {
  const row = family.database.sqlite
    .prepare<[], { id: string; token_hash: Buffer }>("SELECT id, token_hash FROM sessions")
    .all()
    .find((session) => session.token_hash.equals(sha256(token)));
  if (row === undefined) throw new Error("No session has this token");
  return row.id;
}

interface SubscriptionRow {
  readonly member_id: string;
  readonly session_id: string;
  readonly endpoint: string;
  readonly last_sent_at: number | null;
}

/** Every row of the push_subscriptions table, by endpoint. */
function subscriptionRows(family: Family): SubscriptionRow[] {
  return family.database.sqlite
    .prepare<[], SubscriptionRow>(
      "SELECT member_id, session_id, endpoint, last_sent_at FROM push_subscriptions ORDER BY endpoint",
    )
    .all();
}

function endpointsOf(family: Family): string[] {
  return subscriptionRows(family).map((row) => row.endpoint);
}

/** Each row's endpoint with the kind of subscription it is, by endpoint. */
function kindsOf(family: Family): { readonly endpoint: string; readonly kind: string }[] {
  return family.database.sqlite
    .prepare<[], { endpoint: string; kind: string }>(
      "SELECT endpoint, kind FROM push_subscriptions ORDER BY endpoint",
    )
    .all();
}

async function chooseLanguage(
  family: Family,
  member: SignedInTestMember,
  language: "en" | "pl",
): Promise<void> {
  const response = await send(family, "PATCH", "/api/v1/account/profile", {
    cookie: member.cookie,
    payload: { language },
  });
  expect(response.statusCode, response.body).toBe(200);
}

describe("GET /api/v1/notifications/push", () => {
  it("answers the server's VAPID public key, the device's kind and no subscription", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const shared = await signInAgain(family, "dad", true);

    const own = await getPush(family, dad.cookie);
    expect(own).toEqual({
      vapidPublicKey: expect.stringMatching(/^[A-Za-z0-9_-]+$/),
      sharedDevice: false,
      subscription: null,
    });
    const publicKey = Buffer.from(own.vapidPublicKey, "base64url");
    expect(publicKey).toHaveLength(65);
    expect(publicKey[0]).toBe(0x04);
    expect(await getPush(family, shared.cookie)).toEqual({ ...own, sharedDevice: true });
  });

  it("answers 401 signed out", async () => {
    const family = await setup();
    expectProblem(
      await family.app.inject({ method: "GET", url: PUSH_URL }),
      401,
      problemTypes.signInRequired,
    );
  });

  it("is in the committed OpenAPI file, with the subscription's routes", async () => {
    const committed = openApiPaths.parse(JSON.parse(await readFile(openApiFiles.v1, "utf8")));

    expect(
      Object.values(webPushRoutes).map(
        (route) => committed.paths[route.path]?.[route.method]?.operationId,
      ),
    ).toEqual(Object.values(webPushRoutes).map((route) => route.operationId));
  });
});

describe("PUT /api/v1/notifications/push/subscription", () => {
  it("turns push on for the session, and replaces its subscription when sent again", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const sessionId = sessionIdOf(family, dad.token);

    await subscribe(family, dad.cookie, "first");
    expect((await getPush(family, dad.cookie)).subscription).toEqual({
      endpoint: endpointOf("first"),
    });

    await subscribe(family, dad.cookie, "second");
    expect((await getPush(family, dad.cookie)).subscription).toEqual({
      endpoint: endpointOf("second"),
    });
    expect(subscriptionRows(family)).toEqual([
      {
        member_id: dad.member.id,
        session_id: sessionId,
        endpoint: endpointOf("second"),
        last_sent_at: null,
      },
    ]);
  });

  it("keeps each session's subscription apart", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const laptop = await signInAgain(family, "dad");

    await subscribe(family, dad.cookie, "phone");
    expect((await getPush(family, laptop.cookie)).subscription).toBeNull();
    await subscribe(family, laptop.cookie, "laptop");

    expect(endpointsOf(family)).toEqual([endpointOf("laptop"), endpointOf("phone")]);
    expect((await getPush(family, dad.cookie)).subscription?.endpoint).toBe(endpointOf("phone"));
  });

  it("moves an endpoint another member's session had to the caller", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    await subscribe(family, dad.cookie, "family-tablet");

    await subscribe(family, mum.cookie, "family-tablet");

    expect(subscriptionRows(family)).toEqual([
      expect.objectContaining({
        member_id: mum.member.id,
        session_id: sessionIdOf(family, mum.token),
      }),
    ]);
    expect((await getPush(family, dad.cookie)).subscription).toBeNull();
  });

  it("refuses a session on a shared device with 409", async () => {
    const family = await setup();
    await family.makeSignedInMember({ role: "parent", username: "dad" });
    const shared = await signInAgain(family, "dad", true);

    expectProblem(
      await send(family, "PUT", SUBSCRIPTION_URL, {
        cookie: shared.cookie,
        payload: browserSubscription(endpointOf("phone")),
      }),
      409,
      problemTypes.pushNotOnSharedDevice,
    );
    expect(subscriptionRows(family)).toEqual([]);
  });

  it.each([
    "https://push.example.com/abc",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.example/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
  ])("refuses the endpoint %s with 422 push-service-not-allowed", async (endpoint) => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent" });

    expectProblem(
      await send(family, "PUT", SUBSCRIPTION_URL, {
        cookie: dad.cookie,
        payload: browserSubscription(endpoint),
      }),
      422,
      problemTypes.pushServiceNotAllowed,
    );
    expect(subscriptionRows(family)).toEqual([]);
  });

  it("refuses keys of the wrong length with 422 validation-failed", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent" });
    const valid = browserSubscription(endpointOf("phone"));

    for (const keys of [
      { ...valid.keys, p256dh: randomBytes(64).toString("base64url") },
      { ...valid.keys, auth: randomBytes(15).toString("base64url") },
    ]) {
      expectProblem(
        await send(family, "PUT", SUBSCRIPTION_URL, {
          cookie: dad.cookie,
          payload: { ...valid, keys },
        }),
        422,
        problemTypes.validationFailed,
      );
    }
    expect(subscriptionRows(family)).toEqual([]);
  });

  it("refuses a body that isn't a subscription with 400", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent" });
    const valid = browserSubscription(endpointOf("phone"));

    for (const payload of [
      { ...valid, endpoint: "not a url" },
      { ...valid, keys: { ...valid.keys, auth: "not base64url!" } },
      { endpoint: valid.endpoint },
    ]) {
      expectProblem(
        await send(family, "PUT", SUBSCRIPTION_URL, { cookie: dad.cookie, payload }),
        400,
        problemTypes.validationFailed,
      );
    }
  });

  it("answers 401 signed out", async () => {
    const family = await setup();
    expectProblem(
      await send(family, "PUT", SUBSCRIPTION_URL, {
        payload: browserSubscription(endpointOf("phone")),
      }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("DELETE /api/v1/notifications/push/subscription", () => {
  it("turns push off for the session alone, and changes nothing when it is off", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const laptop = await signInAgain(family, "dad");
    await subscribe(family, dad.cookie, "phone");
    await subscribe(family, laptop.cookie, "laptop");

    const first = await send(family, "DELETE", SUBSCRIPTION_URL, { cookie: dad.cookie });
    const again = await send(family, "DELETE", SUBSCRIPTION_URL, { cookie: dad.cookie });

    expect([first.statusCode, again.statusCode]).toEqual([204, 204]);
    expect((await getPush(family, dad.cookie)).subscription).toBeNull();
    expect(endpointsOf(family)).toEqual([endpointOf("laptop")]);
  });

  it("answers 401 signed out", async () => {
    const family = await setup();
    expectProblem(await send(family, "DELETE", SUBSCRIPTION_URL), 401, problemTypes.signInRequired);
  });
});

describe("a session's push subscription", () => {
  it("ends when the session signs out", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const laptop = await signInAgain(family, "dad");
    await subscribe(family, dad.cookie, "phone");
    await subscribe(family, laptop.cookie, "laptop");

    const response = await send(family, "DELETE", "/api/v1/session", { cookie: dad.cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ signedIn: false });
    expect(endpointsOf(family)).toEqual([endpointOf("laptop")]);
  });

  it("ends when the session is ended from the sessions list", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const laptop = await signInAgain(family, "dad");
    await subscribe(family, dad.cookie, "phone");
    await subscribe(family, laptop.cookie, "laptop");

    const response = await send(
      family,
      "DELETE",
      `/api/v1/account/sessions/${sessionIdOf(family, laptop.token)}`,
      { cookie: dad.cookie },
    );

    expect(response.statusCode, response.body).toBe(204);
    expect(endpointsOf(family)).toEqual([endpointOf("phone")]);
  });

  it("ends for the other sessions when the password changes, the current one's kept", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const laptop = await signInAgain(family, "dad");
    await subscribe(family, dad.cookie, "phone");
    await subscribe(family, laptop.cookie, "laptop");

    const response = await send(family, "PUT", "/api/v1/account/password", {
      cookie: dad.cookie,
      payload: { password: "a brand new password for dad" },
    });

    expect(response.statusCode, response.body).toBe(204);
    expect(endpointsOf(family)).toEqual([endpointOf("phone")]);
  });

  it("ends on every device when the member is disabled, and nobody else's does", async () => {
    const family = await setup();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const tablet = await signInAgain(family, "kid");
    await subscribe(family, kid.cookie, "kid-phone");
    await subscribe(family, tablet.cookie, "kid-tablet");
    await subscribe(family, admin.cookie, "admin-phone");

    const response = await send(family, "PUT", `/api/v1/members/${kid.member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: true },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(endpointsOf(family)).toEqual([endpointOf("admin-phone")]);
  });

  it("is deleted with every other of the member's, and their notification settings, when they are removed", async () => {
    const family = await setup();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const tablet = await signInAgain(family, "kid");
    await subscribe(family, kid.cookie, "kid-phone");
    await subscribe(family, tablet.cookie, "kid-tablet");
    await subscribe(family, admin.cookie, "admin-phone");
    for (const member of [kid, admin]) {
      const quietHours = await send(family, "PUT", notificationSettingsRoutes.setQuietHours.path, {
        cookie: member.cookie,
        payload: { enabled: true, from: "22:00", to: "07:00" },
      });
      expect(quietHours.statusCode, quietHours.body).toBe(200);
    }
    // The kid may receive no type of the instance's own, so their setting is stored directly.
    family.database.sqlite
      .prepare(
        "INSERT INTO notification_type_settings (family_id, member_id, type, in_app, push, changed_at) VALUES (?, ?, 'admin-reset', 0, 0, 0)",
      )
      .run(family.familyId, kid.member.id);
    const typeSetting = await send(
      family,
      "PUT",
      notificationSettingsRoutes.setNotificationTypeSetting.path.replace(":type", "admin-reset"),
      { cookie: admin.cookie, payload: { inApp: false, push: true } },
    );
    expect(typeSetting.statusCode, typeSetting.body).toBe(200);

    const response = await send(family, "DELETE", `/api/v1/members/${kid.member.id}`, {
      cookie: admin.cookie,
    });

    expect(response.statusCode, response.body).toBe(204);
    expect(subscriptionRows(family).map((row) => row.member_id)).toEqual([admin.member.id]);
    for (const table of ["notification_type_settings", "notification_quiet_hours"]) {
      const memberIds = family.database.sqlite
        .prepare<[], { member_id: string }>(`SELECT member_id FROM ${table}`)
        .all()
        .map((row) => row.member_id);
      expect(memberIds, table).toEqual([admin.member.id]);
    }
  });
});

describe("the mobile app's push subscription", () => {
  const DISTRIBUTOR_ENDPOINT = "https://ntfy.example/up/abc";

  it("is stored as the mobile app's from a bearer session, and as a browser's from a cookie one", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const appToken = await family.signInApp(dad);

    const fromApp = await send(family, "PUT", SUBSCRIPTION_URL, {
      bearer: appToken,
      payload: { ...browserSubscription(endpointOf("app")), kind: "browser" },
    });
    expect(fromApp.statusCode, fromApp.body).toBe(204);
    const fromBrowser = await send(family, "PUT", SUBSCRIPTION_URL, {
      cookie: dad.cookie,
      payload: { ...browserSubscription(endpointOf("browser")), kind: "mobile-app" },
    });
    expect(fromBrowser.statusCode, fromBrowser.body).toBe(204);

    expect(kindsOf(family)).toEqual([
      { endpoint: endpointOf("app"), kind: "mobile-app" },
      { endpoint: endpointOf("browser"), kind: "browser" },
    ]);
  });

  it("accepts any https distributor at a public address, which a browser can't use", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const appToken = await family.signInApp(dad);

    const fromBrowser = await send(family, "PUT", SUBSCRIPTION_URL, {
      cookie: dad.cookie,
      payload: browserSubscription(DISTRIBUTOR_ENDPOINT),
    });
    expectProblem(fromBrowser, 422, problemTypes.pushServiceNotAllowed);
    expect(fromBrowser.json<{ detail: string }>().detail).toBe(
      "The subscription's address isn't https on a known push service.",
    );
    const fromApp = await send(family, "PUT", SUBSCRIPTION_URL, {
      bearer: appToken,
      payload: browserSubscription(DISTRIBUTOR_ENDPOINT),
    });

    expect(fromApp.statusCode, fromApp.body).toBe(204);
    expect(kindsOf(family)).toEqual([{ endpoint: DISTRIBUTOR_ENDPOINT, kind: "mobile-app" }]);
    expect(family.pushResolver.lookedUp).toEqual(["ntfy.example"]);
  });

  it.each([
    ["a host with a private address among its addresses", "https://inside.example/up"],
    ["a loopback address", "https://127.0.0.1/up"],
    ["an IPv4-mapped private address", "https://[::ffff:192.168.1.2]/up"],
    ["an unique-local address", "https://[fd00::1]/up"],
    ["plain http", "http://ntfy.example/up"],
    ["another port", "https://ntfy.example:8443/up"],
    ["credentials in the address", "https://user:secret@ntfy.example/up"],
  ])("refuses %s from the app with 422 push-service-not-allowed", async (_case, endpoint) => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const appToken = await family.signInApp(dad);
    family.pushResolver.answer("inside.example", [
      { address: "93.184.215.14", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);

    const response = await send(family, "PUT", SUBSCRIPTION_URL, {
      bearer: appToken,
      payload: browserSubscription(endpoint),
    });

    expectProblem(response, 422, problemTypes.pushServiceNotAllowed);
    expect(response.json<{ detail: string }>().detail).toBe(
      "The push address isn't https at a public address.",
    );
    expect(subscriptionRows(family)).toEqual([]);
  });

  it("is never on a shared device: the sessions table refuses an app session there, so no 409 can be dodged", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const appSessionId = sessionIdOf(family, await family.signInApp(dad));

    expect(() =>
      family.database.sqlite
        .prepare("UPDATE sessions SET shared_device = 1 WHERE id = ?")
        .run(appSessionId),
    ).toThrow(/CHECK constraint failed/);
  });

  it("ends when the app signs out, and when the session is ended from the sessions list", async () => {
    const family = await setup();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const phone = await family.signInApp(dad);
    const tablet = await family.signInApp(dad);
    for (const [token, device] of [
      [phone, "phone"],
      [tablet, "tablet"],
    ] as const) {
      const response = await send(family, "PUT", SUBSCRIPTION_URL, {
        bearer: token,
        payload: browserSubscription(endpointOf(device)),
      });
      expect(response.statusCode, response.body).toBe(204);
    }

    const signedOut = await send(family, "DELETE", "/api/v1/session", { bearer: phone });
    expect(signedOut.statusCode, signedOut.body).toBe(200);
    expect(endpointsOf(family)).toEqual([endpointOf("tablet")]);

    const ended = await send(
      family,
      "DELETE",
      `/api/v1/account/sessions/${sessionIdOf(family, tablet)}`,
      { cookie: dad.cookie },
    );
    expect(ended.statusCode, ended.body).toBe(204);
    expect(endpointsOf(family)).toEqual([]);
  });

  it("is deleted when the member is removed", async () => {
    const family = await setup();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const subscribed = await send(family, "PUT", SUBSCRIPTION_URL, {
      bearer: await family.signInApp(kid),
      payload: browserSubscription(DISTRIBUTOR_ENDPOINT),
    });
    expect(subscribed.statusCode, subscribed.body).toBe(204);

    const response = await send(family, "DELETE", `/api/v1/members/${kid.member.id}`, {
      cookie: admin.cookie,
    });

    expect(response.statusCode, response.body).toBe(204);
    expect(subscriptionRows(family)).toEqual([]);
  });
});

/** Two admins: Ola, whom the tests reset, and Gran, who gets the alert in Polish on her phone. */
async function adminsForReset(family: Family) {
  const ola = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    username: "ola",
    displayName: "Ola",
  });
  const gran = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "gran" });
  await chooseLanguage(family, gran, "pl");
  await subscribe(family, gran.cookie, "gran-phone");
  return { ola, gran };
}

async function inAppIdsOf(family: Family, member: SignedInTestMember): Promise<string[]> {
  const response = await family.app.inject({
    method: "GET",
    url: notificationsRoutes.listNotifications.path,
    headers: { cookie: member.cookie },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<NotificationPage>().notifications.map((notification) => notification.id);
}

describe("pushing a notification", () => {
  it("sends the admin-reset alert to the other admin's device, in her language, as her in-app one", async () => {
    const family = await setup();
    const { ola, gran } = await adminsForReset(family);
    await subscribe(family, ola.cookie, "ola-phone");

    await family.resetAdmin("ola");

    const [inAppId] = await inAppIdsOf(family, gran);
    expect(family.pushSender.sent).toEqual([
      {
        endpoint: endpointOf("gran-phone"),
        payload: {
          v: 1,
          id: inAppId,
          namespace: "notifications",
          title: "Zresetowano konto administratora",
          body: "Hasło i drugi składnik konta Ola zresetowano z serwera. Jeśli to nie było zaplanowane, sprawdź dziennik zdarzeń.",
          link: "/settings/audit-log",
          tag: inAppId,
        },
        delivery: { ttlSeconds: 21_600, urgency: "high", topic: topicOf(inAppId ?? "") },
      },
    ]);
    // Ola's sessions ended with the reset, and her device's subscription with them.
    expect(subscriptionRows(family)).toEqual([
      expect.objectContaining({
        member_id: gran.member.id,
        last_sent_at: family.clock.now().getTime(),
      }),
    ]);
  });

  it.each([
    ["refuses it", { outcome: "failed", status: 500, reason: "Server error" } as const],
    ["throws", new Error("The network is down")],
  ])(
    "keeps the in-app notification and the subscription when the push service %s",
    async (_case, answer) => {
      const family = await setup();
      const { gran } = await adminsForReset(family);
      family.pushSender.answer(endpointOf("gran-phone"), answer);

      await family.resetAdmin("ola");

      expect(family.pushSender.sent).toHaveLength(1);
      expect(await inAppIdsOf(family, gran)).toHaveLength(1);
      expect(subscriptionRows(family)).toEqual([
        expect.objectContaining({ member_id: gran.member.id, last_sent_at: null }),
      ]);
    },
  );

  it("deletes the subscription its push service answers 410 for", async () => {
    const family = await setup();
    const { gran } = await adminsForReset(family);
    family.pushSender.answer(endpointOf("gran-phone"), { outcome: "gone", status: 410 });

    await family.resetAdmin("ola");

    expect(family.pushSender.sent).toHaveLength(1);
    expect(subscriptionRows(family)).toEqual([]);
    expect(await inAppIdsOf(family, gran)).toHaveLength(1);
    expect((await getPush(family, gran.cookie)).subscription).toBeNull();
  });

  it("sends a module's notification from the server, tagged by its item, after the API answers", async () => {
    const fixture = composedFixtureModule(undefined, {
      notificationTypes: [noteAddedNotification],
    });
    const family = await setup({ modules: [...instanceModules, fixture.create] });
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    await subscribe(family, dad.cookie, "dad-phone");
    await subscribe(family, kid.cookie, "kid-phone");

    await fixture.notifications().notify({
      type: NOTE_ADDED_NOTIFICATION,
      recipients: { kind: "members", memberIds: [dad.member.id] },
      itemId: "note-1",
      params: { text: "Milk" },
      link: "/fixture-notes/note-1",
    });
    await family.pushSender.sentCount(1);

    const [inAppId] = await inAppIdsOf(family, dad);
    expect(family.pushSender.sent).toEqual([
      {
        endpoint: endpointOf("dad-phone"),
        payload: expect.objectContaining({
          v: 1,
          id: inAppId,
          link: "/fixture-notes/note-1",
          namespace: FIXTURE_MODULE_KEY,
          tag: `${FIXTURE_MODULE_KEY}:note-1`,
        }),
        delivery: {
          ttlSeconds: 21_600,
          urgency: "high",
          topic: topicOf(`${FIXTURE_MODULE_KEY}:note-1`),
        },
      },
    ]);
  });
});
