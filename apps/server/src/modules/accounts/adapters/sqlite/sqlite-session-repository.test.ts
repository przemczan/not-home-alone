import { describe, expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { DEFAULT_SESSION_LIFETIMES, type Session } from "../../domain/session.ts";
import { SqliteSessionRepository } from "./sqlite-session-repository.ts";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const addMember = (id: string): void => {
    database.sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, ?, 'parent', 0, 0, 'red')",
      )
      .run(id, familyId, id, id);
  };
  addMember("ola");
  addMember("ben");
  const clock = new FakeClock();
  const sessions = new SqliteSessionRepository(database.db);
  let count = 0;
  const add = (
    memberId: string,
    options: {
      readonly sharedDevice?: boolean;
      readonly createdAgoMs?: number;
      readonly usedAgoMs?: number;
    } = {},
  ): string => {
    count += 1;
    const now = clock.now().getTime();
    const session: Session = {
      id: `session-${String(count)}`,
      familyId,
      memberId,
      tokenHash: new Uint8Array([count]),
      createdAt: new Date(now - (options.createdAgoMs ?? 0)),
      lastUsedAt: new Date(now - (options.usedAgoMs ?? 0)),
      recentSignInAt: new Date(now),
      sharedDevice: options.sharedDevice ?? false,
      client: "browser",
      userAgent: "Firefox",
      ip: "203.0.113.1",
    };
    sessions.add(session);
    return session.id;
  };
  return { familyId, clock, sessions, add };
}

describe("SqliteSessionRepository", () => {
  it("removes the sessions that ended under the lifetimes for their kind, and answers them", () => {
    const { familyId, clock, sessions, add } = setup();
    const ownLive = add("ola", { usedAgoMs: 30 * DAY_MS - 1 });
    const ownUnused = add("ola", { usedAgoMs: 30 * DAY_MS });
    const ownTooOld = add("ola", { createdAgoMs: 180 * DAY_MS });
    const sharedLive = add("ola", { sharedDevice: true, usedAgoMs: 59 * MINUTE_MS });
    const sharedUnused = add("ola", { sharedDevice: true, usedAgoMs: 60 * MINUTE_MS });
    const sharedTooOld = add("ben", { sharedDevice: true, createdAgoMs: 12 * 60 * MINUTE_MS });

    const removed = sessions.removeEnded(familyId, DEFAULT_SESSION_LIFETIMES, clock.now());

    expect(removed.toSorted()).toEqual(
      [ownUnused, ownTooOld, sharedUnused, sharedTooOld].toSorted(),
    );
    expect(
      sessions
        .listForMember(familyId, "ola")
        .map((session) => session.id)
        .toSorted(),
    ).toEqual([ownLive, sharedLive].toSorted());
    expect(sessions.removeEnded(familyId, DEFAULT_SESSION_LIFETIMES, clock.now())).toEqual([]);
  });

  it("lists a member's sessions last used first, with their kind, user agent and address", () => {
    const { familyId, sessions, add } = setup();
    const older = add("ola", { usedAgoMs: 2 * MINUTE_MS });
    const newer = add("ola", { sharedDevice: true });
    add("ben");

    const listed = sessions.listForMember(familyId, "ola");

    expect(listed.map((session) => session.id)).toEqual([newer, older]);
    expect(listed[0]).toMatchObject({
      sharedDevice: true,
      userAgent: "Firefox",
      ip: "203.0.113.1",
    });
  });

  it("removes every session of one member, answering their ids", () => {
    const { familyId, sessions, add } = setup();
    const first = add("ola");
    const second = add("ola", { sharedDevice: true });
    const bens = add("ben");

    expect(sessions.removeAllForMember(familyId, "ola").toSorted()).toEqual(
      [first, second].toSorted(),
    );
    expect(sessions.listForMember(familyId, "ola")).toEqual([]);
    expect(sessions.findById(familyId, bens)).toBeDefined();
  });
});
