import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../test-support/test-app.ts";
import { families } from "../../database/schema.ts";
import { ensureInstanceFamily } from "../../family.ts";
import type { CheckedPushSubscription } from "./push-endpoint.ts";
import { PushSubscriptions } from "./push-subscriptions.ts";

function checked(name: string): CheckedPushSubscription {
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    p256dh: createECDH("prime256v1").generateKeys(),
    auth: randomBytes(16),
  };
}

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const subscriptions = new PushSubscriptions({ db: database.db, familyId, clock });
  const rows = () =>
    database.sqlite
      .prepare<[], { member_id: string; session_id: string; endpoint: string }>(
        "SELECT member_id, session_id, endpoint FROM push_subscriptions ORDER BY endpoint",
      )
      .all();
  return { database, familyId, clock, subscriptions, rows };
}

describe("PushSubscriptions", () => {
  it("stores a session's subscription with its keys, and finds it by the session", () => {
    const { subscriptions, clock, familyId } = setup();
    const phone = checked("phone");

    subscriptions.upsertForSession("member-1", "session-1", "browser", phone);

    expect(subscriptions.findForSession("session-1")).toEqual({
      id: expect.any(String),
      familyId,
      memberId: "member-1",
      sessionId: "session-1",
      kind: "browser",
      endpoint: phone.endpoint,
      p256dh: phone.p256dh,
      auth: phone.auth,
      createdAt: clock.now(),
      lastSentAt: null,
    });
    expect(subscriptions.findForSession("session-2")).toBeUndefined();
  });

  it("replaces the session's subscription with a new one", () => {
    const { subscriptions, rows } = setup();
    subscriptions.upsertForSession("member-1", "session-1", "browser", checked("old"));
    const newer = checked("new");

    subscriptions.upsertForSession("member-1", "session-1", "browser", newer);

    expect(rows()).toEqual([
      { member_id: "member-1", session_id: "session-1", endpoint: newer.endpoint },
    ]);
  });

  it("moves an endpoint another session had to the caller's session and member", () => {
    const { subscriptions, rows } = setup();
    const shared = checked("shared");
    subscriptions.upsertForSession("member-1", "session-1", "browser", shared);
    subscriptions.upsertForSession("member-2", "session-2", "browser", checked("other"));

    subscriptions.upsertForSession("member-2", "session-2", "browser", shared);

    expect(rows()).toEqual([
      { member_id: "member-2", session_id: "session-2", endpoint: shared.endpoint },
    ]);
    expect(subscriptions.findForSession("session-1")).toBeUndefined();
  });

  it("answers every subscription of the members asked for, each device's once", () => {
    const { subscriptions } = setup();
    subscriptions.upsertForSession("member-1", "phone-1", "browser", checked("phone-1"));
    subscriptions.upsertForSession("member-1", "laptop-1", "browser", checked("laptop-1"));
    subscriptions.upsertForSession("member-2", "phone-2", "browser", checked("phone-2"));
    subscriptions.upsertForSession("member-3", "phone-3", "browser", checked("phone-3"));

    const sessionsOf = (memberIds: string[]) =>
      subscriptions
        .forMembers(memberIds)
        .map((each) => each.sessionId)
        .toSorted();

    expect(sessionsOf(["member-1", "member-2"])).toEqual(["laptop-1", "phone-1", "phone-2"]);
    expect(sessionsOf(["member-1", "member-1"])).toEqual(["laptop-1", "phone-1"]);
    expect(sessionsOf(["nobody"])).toEqual([]);
    expect(sessionsOf([])).toEqual([]);
  });

  it("removes a session's subscription, and one by its id", () => {
    const { subscriptions, rows } = setup();
    subscriptions.upsertForSession("member-1", "session-1", "browser", checked("a"));
    subscriptions.upsertForSession("member-1", "session-2", "browser", checked("b"));
    const second = subscriptions.findForSession("session-2");

    subscriptions.removeForSession("session-1");
    subscriptions.removeForSession("unknown");
    expect(rows().map((row) => row.session_id)).toEqual(["session-2"]);

    subscriptions.removeById(second?.id ?? "");
    expect(rows()).toEqual([]);
  });

  it("removes a member's subscriptions in the transaction it is given, and nobody else's", () => {
    const { database, familyId, subscriptions, rows } = setup();
    subscriptions.upsertForSession("member-1", "phone-1", "browser", checked("phone-1"));
    subscriptions.upsertForSession("member-1", "laptop-1", "browser", checked("laptop-1"));
    subscriptions.upsertForSession("member-2", "phone-2", "browser", checked("phone-2"));

    expect(() =>
      database.db.transaction((tx) => {
        subscriptions.removeForMember(tx, familyId, "member-1");
        throw new Error("The removal failed");
      }),
    ).toThrow("The removal failed");
    expect(rows()).toHaveLength(3);

    database.db.transaction((tx) => {
      subscriptions.removeForMember(tx, familyId, "member-1");
    });
    expect(rows().map((row) => row.session_id)).toEqual(["phone-2"]);
  });

  it("removes the subscriptions whose session isn't live, answering how many", () => {
    const { subscriptions, rows } = setup();
    subscriptions.upsertForSession("member-1", "live", "browser", checked("live"));
    subscriptions.upsertForSession("member-1", "ended-1", "browser", checked("ended-1"));
    subscriptions.upsertForSession("member-2", "ended-2", "browser", checked("ended-2"));

    expect(subscriptions.removeOrphans(new Set(["live", "another-live"]))).toBe(2);
    expect(rows().map((row) => row.session_id)).toEqual(["live"]);
    expect(subscriptions.removeOrphans(new Set(["live"]))).toBe(0);
    expect(subscriptions.removeOrphans(new Set())).toBe(1);
    expect(rows()).toEqual([]);
  });

  it("marks when a push was last sent", () => {
    const { subscriptions, clock } = setup();
    subscriptions.upsertForSession("member-1", "session-1", "browser", checked("a"));
    const id = subscriptions.findForSession("session-1")?.id ?? "";
    clock.advance({ minutes: 5 });

    subscriptions.markSent(id, clock.now());

    expect(subscriptions.findForSession("session-1")?.lastSentAt).toEqual(clock.now());
  });

  it("sees only its own family's subscriptions", () => {
    const { database, subscriptions, clock } = setup();
    database.db.insert(families).values({ id: "family-2", createdAt: new Date() }).run();
    const other = new PushSubscriptions({ db: database.db, familyId: "family-2", clock });
    other.upsertForSession("member-9", "session-9", "browser", checked("other-family"));

    expect(subscriptions.forMembers(["member-9"])).toEqual([]);
    expect(subscriptions.findForSession("session-9")).toBeUndefined();
    expect(subscriptions.removeOrphans(new Set())).toBe(0);
    expect(other.forMembers(["member-9"])).toHaveLength(1);
  });
});
