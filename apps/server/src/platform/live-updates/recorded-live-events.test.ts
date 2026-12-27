import BetterSqlite3 from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { Transactions } from "../database/transactions.ts";
import type { ModuleAudience } from "./audience-filter.ts";
import { RecordedLiveEvents } from "./recorded-live-events.ts";

const CHOSEN = { type: "tasks.task-done", taskId: "t1" };
const everyone: ModuleAudience = { kind: "module" };

function setUp() {
  const happened: string[] = [];
  const transactions = new Transactions(new BetterSqlite3(":memory:"));
  const events = new RecordedLiveEvents({
    transactions,
    webhooks: () => ({
      canChoose: (type) => type === CHOSEN.type,
      record: ({ type }) => happened.push(`recorded ${type}`),
    }),
    stream: () => ({ publish: ({ type }) => happened.push(`sent ${type}`) }),
  });
  return { transactions, events, happened };
}

describe("RecordedLiveEvents", () => {
  it("records an event in the transaction and sends it live after the commit", () => {
    const { transactions, events, happened } = setUp();
    transactions.run(() => {
      events.publish(CHOSEN, { audience: everyone });
      happened.push("rest of the change");
    });
    expect(happened).toEqual([
      "recorded tasks.task-done",
      "rest of the change",
      "sent tasks.task-done",
    ]);
  });

  it("never records an event for a list of members, such as a private item's", () => {
    const { events, happened } = setUp();
    events.publish(CHOSEN, { audience: { kind: "members", memberIds: ["m1"] } });
    expect(happened).toEqual(["sent tasks.task-done"]);
  });

  it("refuses one a webhook may choose outside a transaction, and sends any other at once", () => {
    const { events, happened } = setUp();
    expect(() => {
      events.publish(CHOSEN, { audience: everyone });
    }).toThrow("published in its change's transaction");
    events.publish({ type: "tasks.task-changed", taskId: "t1" }, { audience: everyone });
    expect(happened).toEqual(["sent tasks.task-changed"]);
  });
});
