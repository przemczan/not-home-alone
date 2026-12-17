import { describe, expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { RemoveEndedEmailConfirmations } from "../../application/email-confirmations.ts";
import {
  EMAIL_CONFIRMATION_LIFETIME_MS,
  type EmailConfirmation,
} from "../../domain/email-confirmation.ts";
import { SqliteEmailConfirmationRepository } from "./sqlite-email-confirmation-repository.ts";

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  database.sqlite
    .prepare(
      `INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
       VALUES ('mum', ?, 'mum', 'Mum', 'parent', 1, 0, 'red'),
              ('kid', ?, 'kid', 'Kid', 'child', 0, 0, 'orange')`,
    )
    .run(familyId, familyId);
  const clock = new FakeClock();
  const confirmations = new SqliteEmailConfirmationRepository(database.db);
  let count = 0;
  const add = (memberId = "mum"): EmailConfirmation => {
    count += 1;
    const now = clock.now();
    const confirmation: EmailConfirmation = {
      id: `link-${String(count)}`,
      familyId,
      memberId,
      email: `${memberId}@example.com`,
      tokenHash: new Uint8Array([count]),
      createdAt: now,
      expiresAt: new Date(now.getTime() + EMAIL_CONFIRMATION_LIFETIME_MS),
      usedAt: null,
    };
    confirmations.add(confirmation);
    return confirmation;
  };
  const ids = (): string[] =>
    database.sqlite
      .prepare<[], { id: string }>("SELECT id FROM email_confirmations ORDER BY id")
      .all()
      .map((row) => row.id);
  return { database, familyId, clock, confirmations, add, ids };
}

describe("SqliteEmailConfirmationRepository", () => {
  it("finds a link by its token's hash in its family only", () => {
    const { familyId, confirmations, add } = setup();
    const link = add();

    expect(confirmations.findByTokenHash(familyId, link.tokenHash)).toMatchObject({
      id: link.id,
      memberId: "mum",
      email: "mum@example.com",
      expiresAt: link.expiresAt,
      usedAt: null,
    });
    expect(confirmations.findByTokenHash(familyId, new Uint8Array([99]))).toBeUndefined();
    expect(confirmations.findByTokenHash("another-family", link.tokenHash)).toBeUndefined();
  });

  it("marks a link used once, and only before it expires", () => {
    const { familyId, clock, confirmations, add } = setup();
    const used = add();
    const expired = add("kid");

    expect(confirmations.markUsed(familyId, used.id, clock.now())).toBe(true);
    expect(confirmations.markUsed(familyId, used.id, clock.now())).toBe(false);
    expect(confirmations.findByTokenHash(familyId, used.tokenHash)?.usedAt).toEqual(clock.now());
    clock.advance({ ms: EMAIL_CONFIRMATION_LIFETIME_MS });
    expect(confirmations.markUsed(familyId, expired.id, clock.now())).toBe(false);
  });

  it("answers the member's newest link not used yet", () => {
    const { familyId, clock, confirmations, add } = setup();
    add();
    clock.advance({ minutes: 1 });
    const newest = add();
    clock.advance({ minutes: 1 });
    const used = add();
    confirmations.markUsed(familyId, used.id, clock.now());

    expect(confirmations.findLatestUnused(familyId, "mum")?.id).toBe(newest.id);
    expect(confirmations.findLatestUnused(familyId, "kid")).toBeUndefined();
  });

  it("removes every link of one member's, used or not", () => {
    const { familyId, clock, confirmations, add, ids } = setup();
    const used = add();
    confirmations.markUsed(familyId, used.id, clock.now());
    add();
    const kids = add("kid");

    confirmations.removeForMember(familyId, "mum");

    expect(ids()).toEqual([kids.id]);
  });

  it("deletes a member's links with them", () => {
    const { database, add, ids } = setup();
    add();

    database.sqlite.exec("DELETE FROM members WHERE id = 'mum'");

    expect(ids()).toEqual([]);
  });
});

describe("RemoveEndedEmailConfirmations", () => {
  it("sweeps the links used or expired, keeping the open ones", () => {
    const { familyId, clock, confirmations, add, ids } = setup();
    const sweep = new RemoveEndedEmailConfirmations({ confirmations, clock });
    const used = add();
    confirmations.markUsed(familyId, used.id, clock.now());
    const expiring = add("kid");
    clock.advance({ ms: EMAIL_CONFIRMATION_LIFETIME_MS - 1 });
    const open = add();

    expect(sweep.execute(familyId)).toBe(1);
    expect(ids()).toEqual([expiring.id, open.id]);
    clock.advance({ ms: 1 });
    expect(sweep.execute(familyId)).toBe(1);
    expect(ids()).toEqual([open.id]);
    expect(sweep.execute("another-family")).toBe(0);
    expect(sweep.execute(familyId)).toBe(0);
  });
});
