import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries } from "../../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../../test/support/members.ts";
import { AuditLog } from "../../../platform/audit/audit-log.ts";
import { SqliteAssistantCodeRepository } from "../adapters/sqlite/sqlite-assistant-repositories.ts";
import { SqliteConnectionRepository } from "../adapters/sqlite/sqlite-connection-repository.ts";
import { SqliteMemberRepository } from "../adapters/sqlite/sqlite-member-repository.ts";
import { SqliteSessionRepository } from "../adapters/sqlite/sqlite-session-repository.ts";
import { SqliteTransactionRunner } from "../adapters/sqlite/sqlite-transaction-runner.ts";
import { LastAdmin } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import { AssistantEnder } from "./assistant-ender.ts";
import { EndMemberSessions } from "./end-member-sessions.ts";
import { LeaveFamily, MemberRemover, RemoveMember } from "./remove-member.ts";
import { SetAdmin } from "./set-admin.ts";
import { SetMemberDisabled } from "./set-member-disabled.ts";

const origin = { ip: "203.0.113.20", userAgent: null };

let family: Family;
let ended: string[];

beforeEach(async () => {
  family = await makeFamily();
  ended = [];
});
afterEach(async () => {
  await family.close();
});

/** The last admin is refused before anything is removed, so the removal's other parts never run. */
function notReached(): never {
  throw new Error("The last admin's removal went past its guard");
}

/** The use cases on the family's database, telling `ended` of each session that ends. */
function useCases() {
  const audit = new AuditLog({
    db: family.database.db,
    familyId: family.familyId,
    clock: family.clock,
  });
  const dependencies = {
    members: new SqliteMemberRepository(family.database.db),
    sessions: new SqliteSessionRepository(family.database.db),
    notifier: { sessionEnded: (id: string) => ended.push(id) },
    membersChanged: { membersChanged: () => undefined },
    transactions: new SqliteTransactionRunner(family.database.sqlite),
    clock: family.clock,
    audit,
    assistants: new AssistantEnder({
      connections: new SqliteConnectionRepository(family.database.db),
      codes: new SqliteAssistantCodeRepository(family.database.db),
      clock: family.clock,
      audit,
    }),
    // These members have no second factors, so no recovery codes to remove.
    secondFactors: { removeCodesUnlessSecondStep: () => false },
  };
  const remover = new MemberRemover({
    ...dependencies,
    keeper: { removeAll: notReached },
    ssoLinks: { removeAllForMember: notReached },
    ssoFlows: { removeAllForMember: notReached },
    links: { removeAllForMember: notReached },
    emailConfirmations: { removeForMember: notReached },
    invitations: { revokeOpenCreatedBy: notReached },
    avatarFiles: { deleteInTransaction: notReached },
    memberData: { remove: notReached },
  });
  return {
    setMemberDisabled: new SetMemberDisabled(dependencies),
    setAdmin: new SetAdmin(dependencies),
    endMemberSessions: new EndMemberSessions(dependencies),
    removeMember: new RemoveMember({ remover, members: dependencies.members }),
    leaveFamily: new LeaveFamily({ remover, members: dependencies.members }),
  };
}

/** An admin acting as the routes see them: signed in just now. */
function adminActor(memberId: string): Actor {
  return {
    memberId,
    familyId: family.familyId,
    role: "parent",
    isAdmin: true,
    recentSignInUntil: new Date(family.clock.now().getTime() + 10 * 60 * 1000),
  };
}

function sessionIdsOf(memberId: string): string[] {
  return family.database.sqlite
    .prepare<[string], { id: string }>("SELECT id FROM sessions WHERE member_id = ?")
    .all(memberId)
    .map((row) => row.id);
}

describe("the family's last enabled admin", () => {
  it("can't be disabled, even by an admin who was disabled meanwhile", async () => {
    const ola = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { setMemberDisabled } = useCases();

    // Ola disables Ben; Ben, whose request was already past the guard, disables Ola.
    setMemberDisabled.execute(adminActor(ola.member.id), ben.member.id, true, origin);
    expect(() =>
      setMemberDisabled.execute(adminActor(ben.member.id), ola.member.id, true, origin),
    ).toThrow(LastAdmin);

    const members = new SqliteMemberRepository(family.database.db);
    expect(members.findById(family.familyId, ola.member.id)?.disabledAt).toBeNull();
    expect(members.countAdmins(family.familyId)).toBe(1);
    expect(auditEntries(family, "member.disabled").map((entry) => entry.targetMemberId)).toEqual([
      ben.member.id,
    ]);
  });

  it("can't be unmarked, even by another admin who was disabled meanwhile", async () => {
    const ola = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { setMemberDisabled, setAdmin } = useCases();

    setMemberDisabled.execute(adminActor(ola.member.id), ben.member.id, true, origin);

    expect(() => setAdmin.execute(adminActor(ben.member.id), ola.member.id, false, origin)).toThrow(
      LastAdmin,
    );
    expect(() => setAdmin.execute(adminActor(ola.member.id), ola.member.id, false, origin)).toThrow(
      LastAdmin,
    );
    expect(auditEntries(family, "member.admin-unmarked")).toEqual([]);
  });

  it("can't be removed, even by another admin who was disabled meanwhile", async () => {
    const ola = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { setMemberDisabled, removeMember } = useCases();

    setMemberDisabled.execute(adminActor(ola.member.id), ben.member.id, true, origin);

    await expect(
      removeMember.execute(adminActor(ben.member.id), ola.member.id, origin),
    ).rejects.toThrow(LastAdmin);
    const members = new SqliteMemberRepository(family.database.db);
    expect(members.findById(family.familyId, ola.member.id)).toMatchObject({
      isAdmin: true,
      removedAt: null,
    });
    expect(auditEntries(family, "member.removed")).toEqual([]);
  });

  it("can't delete their own account while the only other admin is disabled", async () => {
    const ola = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { setMemberDisabled, leaveFamily } = useCases();

    setMemberDisabled.execute(adminActor(ola.member.id), ben.member.id, true, origin);

    await expect(leaveFamily.execute(adminActor(ola.member.id), origin)).rejects.toThrow(LastAdmin);
    expect(sessionIdsOf(ola.member.id)).not.toEqual([]);
    expect(auditEntries(family, "member.removed")).toEqual([]);
  });
});

describe("ending a member's sessions", () => {
  it("tells the session-ended notifier of each session that ends, disabling or not", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    const dad = await family.makeSignedInMember({ role: "parent" });
    const { setMemberDisabled, endMemberSessions } = useCases();
    const kidsSessions = sessionIdsOf(kid.member.id);
    const dadsSessions = sessionIdsOf(dad.member.id);

    expect(endMemberSessions.execute(adminActor(admin.member.id), dad.member.id, origin)).toBe(
      dadsSessions.length,
    );
    setMemberDisabled.execute(adminActor(admin.member.id), kid.member.id, true, origin);

    expect(ended).toEqual([...dadsSessions, ...kidsSessions]);
    expect(sessionIdsOf(kid.member.id)).toEqual([]);
    expect(sessionIdsOf(dad.member.id)).toEqual([]);
    expect(sessionIdsOf(admin.member.id)).not.toEqual([]);
  });
});
