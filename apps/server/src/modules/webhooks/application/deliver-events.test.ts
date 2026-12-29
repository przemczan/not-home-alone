import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Database } from "../../../platform/database/open.ts";
import { Transactions } from "../../../platform/database/transactions.ts";
import { ensureInstanceFamily } from "../../../platform/family.ts";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../../test-support/test-app.ts";
import { SqliteOutbox } from "../adapters/sqlite/sqlite-outbox.ts";
import { SqliteWebhookRepository } from "../adapters/sqlite/sqlite-webhook-repository.ts";
import { signatureHeader } from "../domain/signature.ts";
import type { Webhook } from "../domain/webhook.ts";
import type { OutboxEvent } from "../ports/outbox.ts";
import type { SendOutcome, WebhookRequest } from "../ports/webhook-sender.ts";
import { DeliverEvents } from "./deliver-events.ts";

const WEBHOOK = "webhook";
const NEW_SECRET = "whsec_bmV3";
const OLD_SECRET = "whsec_b2xk";

let database: Database;
let familyId: string;
let clock: FakeClock;
let outbox: SqliteOutbox;
let webhooks: SqliteWebhookRepository;
let requests: WebhookRequest[];
let status: number;
let membersWhoChoseIt: Set<string>;
let alerts: { name: string; reason: string }[];
let delivery: DeliverEvents;

beforeEach(() => {
  database = migratedDatabase();
  // No member rows for the webhook's maker to lead to.
  database.sqlite.pragma("foreign_keys = off");
  familyId = ensureInstanceFamily(database.db);
  clock = new FakeClock();
  outbox = new SqliteOutbox(database.db);
  webhooks = new SqliteWebhookRepository(database.db);
  requests = [];
  status = 204;
  membersWhoChoseIt = new Set(["anna"]);
  alerts = [];
  delivery = new DeliverEvents({
    webhooks,
    outbox,
    bodies: { of: () => "{}", ofTest: () => ({ type: "webhooks.test", body: "{}" }) },
    secrets: {
      make: () => ({ text: NEW_SECRET, sealed: Buffer.from(NEW_SECRET) }),
      open: (sealed) => Buffer.from(sealed).toString("utf8"),
    },
    sender: {
      send: (request): Promise<SendOutcome> => {
        requests.push(request);
        return Promise.resolve({ kind: "answered", status, askedDelayMs: null });
      },
    },
    transactions: new Transactions(database.sqlite),
    modules: { isOn: () => true },
    connectionPlaces: { mayKnowOf: (memberId) => membersWhoChoseIt.has(memberId) },
    alerts: { webhookSwitchedOff: (alert) => alerts.push({ ...alert }) },
    clock,
    logger: silentLogger,
    moduleKey: "webhooks",
    familyId: () => familyId,
    random: () => 0.5,
  });
  delivery.start();
});

afterEach(async () => {
  await delivery.stop();
  database.sqlite.close();
});

function addWebhook(changes: Partial<Webhook> = {}): void {
  webhooks.add({
    id: WEBHOOK,
    familyId,
    name: "Workshop",
    address: "https://receiver.example/hook",
    inHomeNetwork: false,
    events: ["task-added", "someone-arrives-at-a-place"],
    secrets: { current: Buffer.from(NEW_SECRET), previous: null },
    madeBy: "admin",
    createdAt: clock.now(),
    failingSince: null,
    switchedOffBecause: null,
    setUpAgain: false,
    ...changes,
  });
}

function addEvent(id: string, changes: Partial<OutboxEvent> = {}): void {
  outbox.add(
    {
      id,
      familyId,
      type: "tasks.task-created",
      moduleKey: "tasks",
      body: "{}",
      about: null,
      happenedAt: clock.now(),
      giveUpAt: null,
      ...changes,
    },
    [WEBHOOK],
  );
}

function addressChangedTo(address: string): void {
  const webhook = webhooks.find(familyId, WEBHOOK);
  if (webhook === undefined) throw new Error("There is no webhook");
  webhooks.save({ ...webhook, address });
}

/** An event that Anna arrived at school, given up 10 minutes later. */
function addAnnaArrived(id: string): void {
  addEvent(id, {
    type: "location.member-arrived-at-place",
    moduleKey: "location",
    about: { memberId: "anna", placeId: "school" },
    giveUpAt: new Date(clock.now().getTime() + 10 * 60 * 1000),
  });
}

function states(): readonly string[] {
  return outbox.latest(familyId, WEBHOOK, 50).map(({ state }) => state);
}

it("switches a webhook off once it has failed for 5 days, and tells the admins", async () => {
  status = 503;
  addWebhook({ failingSince: clock.now() });
  clock.advance({ days: 5, minutes: -1 });
  addEvent("within the 5 days");
  delivery.wake();
  await vi.waitFor(() => {
    expect(states()).toEqual(["waiting"]);
    expect(outbox.latest(familyId, WEBHOOK, 1)).toMatchObject([{ tries: 1, status: 503 }]);
  });
  expect(alerts).toEqual([]);

  clock.advance({ minutes: 2 });
  delivery.wake();

  await vi.waitFor(() => {
    expect(alerts).toEqual([{ name: "Workshop", reason: "failing" }]);
  });
  expect(webhooks.find(familyId, WEBHOOK)).toMatchObject({ switchedOffBecause: "failing" });
  expect(states()).toEqual(["given-up"]);
});

it("keeps an event for the new address when the old one answers 410 Gone meanwhile", async () => {
  status = 410;
  addWebhook();
  addEvent("on its way");
  delivery.wake();
  addressChangedTo("https://new.example/hook");
  await vi.waitFor(() => {
    expect(outbox.latest(familyId, WEBHOOK, 1)).toMatchObject([{ state: "waiting", tries: 1 }]);
  });
  expect(webhooks.find(familyId, WEBHOOK)).toMatchObject({
    switchedOffBecause: null,
    failingSince: null,
  });
  expect(alerts).toEqual([]);
});

it("never sends who arrived once the member no longer allows it, or 10 minutes late", async () => {
  addWebhook();
  addAnnaArrived("allowed");
  delivery.wake();
  await vi.waitFor(() => {
    expect(states()).toEqual(["delivered"]);
  });

  addAnnaArrived("late");
  clock.advance({ minutes: 11 });
  addAnnaArrived("no longer allowed");
  membersWhoChoseIt.clear();
  delivery.wake();

  expect(states()).toEqual(["given-up", "given-up", "delivered"]);
  expect(requests.map(({ id }) => id)).toEqual(["allowed"]);
});

it("signs with the replaced secret too, until its day is over", async () => {
  const until = new Date(clock.now().getTime() + 24 * 60 * 60 * 1000);
  addWebhook({
    secrets: {
      current: Buffer.from(NEW_SECRET),
      previous: { sealed: Buffer.from(OLD_SECRET), until },
    },
  });
  addEvent("within the day");
  delivery.wake();
  await vi.waitFor(() => {
    expect(states()).toEqual(["delivered"]);
  });
  clock.set(until);
  addEvent("after it");
  delivery.wake();

  const [within, after] = requests;
  expect(within?.signature).toBe(signatureFrom([NEW_SECRET, OLD_SECRET], within));
  expect(after?.signature).toBe(signatureFrom([NEW_SECRET], after));
});

function signatureFrom(secrets: readonly string[], request: WebhookRequest | undefined): string {
  if (request === undefined) throw new Error("Nothing was sent");
  return signatureHeader(secrets, request);
}
