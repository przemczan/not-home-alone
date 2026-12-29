import { randomBytes } from "node:crypto";
import {
  problemTypes,
  webhooksRoutes,
  type Webhook,
  type WebhookDelivery,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeFamily,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import type {
  OutgoingRequests,
  OutgoingStatusRequest,
  OutgoingStatusResult,
} from "../../../../platform/outgoing-requests/outgoing-request.ts";
import { apiHeaders, migratedDatabase } from "../../../../test-support/test-app.ts";
import { signatureHeader } from "../../domain/signature.ts";

/** The other address: keeps what it was sent, and answers 204 until a test has it answer otherwise. */
class Receiver implements OutgoingRequests {
  readonly requests: OutgoingStatusRequest[] = [];
  status = 204;

  send(): Promise<never> {
    return Promise.reject(new Error("A webhook's answer is never read"));
  }

  sendForStatus(request: OutgoingStatusRequest): Promise<OutgoingStatusResult> {
    this.requests.push(request);
    return Promise.resolve({ kind: "answered", status: this.status, retryAfter: null });
  }
}

const setup = {
  name: "Workshop",
  address: "https://receiver.example/hook",
  inHomeNetwork: false,
  events: ["task-added"],
} as const;

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map((family) => family.close()));
});

async function familyWith(receiver: Receiver, options: FamilyOptions = {}): Promise<Family> {
  const family = await makeFamily({ ...options, outgoingRequests: receiver });
  families.push(family);
  return family;
}

type Method = "GET" | "POST" | "PATCH" | "PUT";

function call(
  family: Family,
  member: SignedInTestMember,
  method: Method,
  url: string,
  payload?: object,
) {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function makeWebhook(family: Family, admin: SignedInTestMember, changes: object = {}) {
  const response = await call(family, admin, "POST", webhooksRoutes.createWebhook.path, {
    ...setup,
    ...changes,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ webhook: Webhook; secret: string }>();
}

async function addTask(family: Family, member: SignedInTestMember, details: object = {}) {
  const response = await call(family, member, "POST", "/api/v1/tasks", {
    title: "Water the plants",
    ...details,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ id: string }>().id;
}

async function deliveriesOf(family: Family, admin: SignedInTestMember, webhook: Webhook) {
  const url = `/api/v1/webhooks/${webhook.id}/deliveries`;
  const response = await call(family, admin, "GET", url);
  return response.json<{ deliveries: WebhookDelivery[] }>().deliveries;
}

async function webhookNow(family: Family, admin: SignedInTestMember) {
  const response = await call(family, admin, "GET", webhooksRoutes.listWebhooks.path);
  return response.json<{ webhooks: Webhook[] }>().webhooks[0];
}

describe("a webhook", () => {
  it("is sent a signed request for a shared task, and nothing for a private one", async () => {
    const receiver = new Receiver();
    const family = await familyWith(receiver);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { webhook, secret } = await makeWebhook(family, admin);

    await addTask(family, admin, { private: true });
    const taskId = await addTask(family, admin);

    await vi.waitFor(async () => {
      expect(await deliveriesOf(family, admin, webhook)).toMatchObject([
        { eventType: "tasks.task-created", state: "delivered", tries: 1, status: 204 },
      ]);
    });
    const [request] = receiver.requests;
    expect(receiver.requests).toHaveLength(1);
    const headers = request?.headers ?? {};
    const body = request?.body ?? "";
    expect(JSON.parse(body)).toEqual({
      type: "tasks.task-created",
      timestamp: family.clock.now().toISOString(),
      data: { familyId: family.familyId, taskId, read: `/api/v1/tasks/${taskId}` },
    });
    expect(headers["webhook-signature"]).toBe(
      signatureHeader([secret], {
        id: headers["webhook-id"] ?? "",
        timestamp: Math.floor(family.clock.now().getTime() / 1000),
        body,
      }),
    );
  });

  it("keeps a change and its event together, or neither", async () => {
    const database = migratedDatabase();
    const receiver = new Receiver();
    const family = await familyWith(receiver, { database });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await makeWebhook(family, admin);
    database.sqlite.exec(`CREATE TRIGGER full_disk BEFORE INSERT ON webhook_deliveries
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);

    const response = await call(family, admin, "POST", "/api/v1/tasks", { title: "Never kept" });

    expect(response.statusCode).toBe(500);
    for (const table of ["tasks", "webhook_outbox"]) {
      expect(database.sqlite.prepare(`SELECT id FROM ${table}`).all()).toEqual([]);
    }
    expect(receiver.requests).toEqual([]);
  });

  it("gets what waited at a restart from the server started next", async () => {
    const database = migratedDatabase();
    const secretKey = randomBytes(32);
    const down = new Receiver();
    down.status = 503;
    const before = await makeFamily({ database, secretKey, outgoingRequests: down });
    const admin = await before.makeSignedInMember({ role: "parent", isAdmin: true });
    const { webhook } = await makeWebhook(before, admin);
    await addTask(before, admin);
    await vi.waitFor(async () => {
      expect(await deliveriesOf(before, admin, webhook)).toMatchObject([{ tries: 1 }]);
    });
    expect(await webhookNow(before, admin)).toMatchObject({ state: "failing" });
    await before.close();
    // The next server's clock starts where this one's did, so the retry is made due.
    database.sqlite.exec("UPDATE webhook_deliveries SET next_try_at = created_at");

    const receiver = new Receiver();
    const after = await familyWith(receiver, { database, secretKey });

    await vi.waitFor(async () => {
      expect(await deliveriesOf(after, admin, webhook)).toMatchObject([
        { state: "delivered", tries: 2 },
      ]);
    });
    expect(receiver.requests[0]?.headers["webhook-id"]).toBe(
      down.requests[0]?.headers["webhook-id"],
    );
    expect(await webhookNow(after, admin)).toMatchObject({ state: "working", failingSince: null });
  });

  it("is switched off at once by 410 Gone, and starts with new events once on again", async () => {
    const receiver = new Receiver();
    receiver.status = 410;
    const family = await familyWith(receiver);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { webhook } = await makeWebhook(family, admin);

    await addTask(family, admin);
    await vi.waitFor(async () => {
      expect(await webhookNow(family, admin)).toMatchObject({
        state: "switched-off",
        switchedOffBecause: "gone",
      });
    });
    await addTask(family, admin);
    expect(await deliveriesOf(family, admin, webhook)).toMatchObject([
      { state: "given-up", status: 410 },
    ]);

    const on = await call(family, admin, "PATCH", `/api/v1/webhooks/${webhook.id}`, { on: true });
    expect(on.json()).toMatchObject({ state: "working", switchedOffBecause: null });
  });

  it("is sent a test, which is listed and leaves its state alone", async () => {
    const receiver = new Receiver();
    receiver.status = 500;
    const family = await familyWith(receiver);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { webhook } = await makeWebhook(family, admin);

    const test = await call(family, admin, "POST", `/api/v1/webhooks/${webhook.id}/test`);

    expect(test.json()).toEqual({ delivered: false, status: 500, failure: null });
    expect(await deliveriesOf(family, admin, webhook)).toMatchObject([
      { eventType: "webhooks.test", state: "given-up" },
    ]);
    expect(await webhookNow(family, admin)).toMatchObject({ state: "working" });
  });

  it("is to be set up again until its events are saved, or an admin says it is fine", async () => {
    const database = migratedDatabase();
    const family = await familyWith(new Receiver(), { database });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { webhook } = await makeWebhook(family, admin);
    expect(webhook).toMatchObject({ setUpAgain: false });

    // As the migration leaves one that was told of home or away alone.
    for (const [change, setUpAgain, events] of [
      [{ name: "Hall lights" }, true, []],
      [{ setUpAgain: false }, false, []],
      [{ events: ["someone-arrives-at-a-place"] }, false, ["someone-arrives-at-a-place"]],
    ] as const) {
      database.sqlite.exec("UPDATE webhooks SET set_up_again = 1, events = '[]'");
      const changed = await call(family, admin, "PATCH", `/api/v1/webhooks/${webhook.id}`, change);
      expect(changed.json()).toMatchObject({ setUpAgain, events });
      expect(await webhookNow(family, admin)).toMatchObject({ setUpAgain, events });
    }
  });

  it("isn't made with an http address outside the home network", async () => {
    const family = await familyWith(new Receiver());
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await call(family, admin, "POST", webhooksRoutes.createWebhook.path, {
      ...setup,
      address: "http://receiver.example/hook",
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ type: problemTypes.webhookAddressNotAllowed });
  });

  it("is an admin's alone", async () => {
    const family = await familyWith(new Receiver());
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });

    const listed = await call(family, parent, "GET", webhooksRoutes.listWebhooks.path);
    const made = await call(family, parent, "POST", webhooksRoutes.createWebhook.path, setup);

    expect([listed.statusCode, made.statusCode]).toEqual([403, 403]);
  });
});
