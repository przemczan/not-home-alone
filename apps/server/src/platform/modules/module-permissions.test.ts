import { describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import { AuditLog } from "../audit/audit-log.ts";
import type { AuditOrigin } from "../audit/audit-entry.ts";
import type { Database } from "../database/open.ts";
import { DomainEventBus } from "../events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../family.ts";
import { MemberPermissionChanged } from "./member-permission-changed.ts";
import type { ModuleDefinition } from "./module-definition.ts";
import { ModulePermissions, type PermissionHolder } from "./module-permissions.ts";
import { ModuleRegistry } from "./module-registry.ts";

const OTHER_MODULE_KEY = "other-notes";

const child: PermissionHolder = { memberId: "child-1", role: "child", isAdmin: false };
const otherChild: PermissionHolder = { memberId: "child-2", role: "child", isAdmin: false };
const parent: PermissionHolder = { memberId: "parent-1", role: "parent", isAdmin: false };
const admin: PermissionHolder = { memberId: "admin-1", role: "parent", isAdmin: true };

const by = {
  actorMemberId: admin.memberId,
  origin: { ip: "203.0.113.7", userAgent: "test-agent" } satisfies AuditOrigin,
};

/** The fixture's hooks a test gives it. */
type FixtureHooks = Partial<
  Pick<ModuleDefinition, "accessLost" | "permissionChanged" | "adminsOnly">
>;

/**
 * The fixture (Parents edit, Children view), with the hooks given, and a second module (Parents
 * view, Children none).
 */
function registry(hooks: FixtureHooks): ModuleRegistry {
  return new ModuleRegistry([
    { ...fixtureModule(), ...hooks },
    {
      ...fixtureModule({ parent: "view", child: "none" }),
      key: OTHER_MODULE_KEY,
      routes: [],
      eventTypes: [],
    },
  ]);
}

function setup(database: Database = migratedDatabase(), hooks: FixtureHooks = {}) {
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const auditLog = new AuditLog({ db: database.db, familyId, clock });
  const events = new DomainEventBus(silentLogger);
  const published: MemberPermissionChanged[] = [];
  events.subscribe(MemberPermissionChanged, (event) => {
    published.push(event);
  });
  const permissions = new ModulePermissions({
    registry: registry(hooks),
    db: database.db,
    familyId,
    events,
    clock,
    auditLog,
  });
  const entries = () =>
    auditLog.list({ types: ["member.permissions-changed"] }, undefined, 1000).entries;
  return { database, familyId, clock, permissions, published, entries };
}

function rows(database: Database): unknown[] {
  return database.sqlite
    .prepare("SELECT member_id, module_key, permission FROM member_module_permissions")
    .all();
}

describe("ModulePermissions", () => {
  it("gives a module only admins have to admins alone, and lets nobody set it", async () => {
    const { permissions, published } = setup(undefined, { adminsOnly: true });
    expect(permissions.permissionFor(parent, FIXTURE_MODULE_KEY)).toBe("none");
    expect(permissions.permissionFor(admin, FIXTURE_MODULE_KEY)).toBe("edit");

    const listed = await permissions.setFor(
      parent,
      { [FIXTURE_MODULE_KEY]: "edit" },
      { actorMemberId: "a1", origin: { ip: null, userAgent: null } },
    );
    expect(listed.map(({ key }) => key)).toEqual([OTHER_MODULE_KEY]);
    expect(permissions.permissionFor(parent, FIXTURE_MODULE_KEY)).toBe("none");
    expect(published).toEqual([]);
  });

  it("answers the role's default for a member with none of their own, whether admin or not", () => {
    const { permissions } = setup();
    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("view");
    expect(permissions.permissionFor(parent, FIXTURE_MODULE_KEY)).toBe("edit");
    expect(permissions.permissionFor(admin, FIXTURE_MODULE_KEY)).toBe("edit");
    expect(permissions.permissionFor(admin, OTHER_MODULE_KEY)).toBe("view");
    expect(permissions.permissionFor(child, OTHER_MODULE_KEY)).toBe("none");
  });

  it("answers none for a module the instance doesn't have", () => {
    const { permissions } = setup();
    expect(permissions.permissionFor(admin, "no-such-module")).toBe("none");
  });

  it("answers the member's own permission once set, for them alone", async () => {
    const { permissions } = setup();
    await permissions.setFor(
      child,
      { [FIXTURE_MODULE_KEY]: "none", [OTHER_MODULE_KEY]: "edit" },
      by,
    );

    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("none");
    expect(permissions.permissionFor(child, OTHER_MODULE_KEY)).toBe("edit");
    expect(permissions.permissionFor(otherChild, FIXTURE_MODULE_KEY)).toBe("view");
    expect(permissions.listFor(child)).toEqual([
      { key: FIXTURE_MODULE_KEY, permission: "none", roleDefault: "view", overridden: true },
      { key: OTHER_MODULE_KEY, permission: "edit", roleDefault: "none", overridden: true },
    ]);
    expect(permissions.listFor(otherChild)).toEqual([
      { key: FIXTURE_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
      { key: OTHER_MODULE_KEY, permission: "none", roleDefault: "none", overridden: false },
    ]);
  });

  it("keeps an admin's own permission like anyone's: being an admin adds nothing", async () => {
    const { permissions } = setup();
    await permissions.setFor(
      admin,
      { [FIXTURE_MODULE_KEY]: "view" },
      { ...by, actorMemberId: "a2" },
    );
    expect(permissions.permissionFor(admin, FIXTURE_MODULE_KEY)).toBe("view");
  });

  it("saves only a permission that differs from the default, removing it when set back", async () => {
    const { database, permissions } = setup();
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "edit" }, by);
    expect(rows(database)).toEqual([
      { member_id: child.memberId, module_key: FIXTURE_MODULE_KEY, permission: "edit" },
    ]);

    const answer = await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "view" }, by);

    expect(rows(database)).toEqual([]);
    expect(answer[0]).toEqual({
      key: FIXTURE_MODULE_KEY,
      permission: "view",
      roleDefault: "view",
      overridden: false,
    });
    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("view");
  });

  it("loads the saved permissions when made again on the same database", async () => {
    const { database, permissions } = setup();
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    await permissions.setFor(parent, { [OTHER_MODULE_KEY]: "edit" }, by);

    const { permissions: reloaded } = setup(database);

    expect(reloaded.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("none");
    expect(reloaded.permissionFor(parent, OTHER_MODULE_KEY)).toBe("edit");
    expect(reloaded.permissionFor(otherChild, FIXTURE_MODULE_KEY)).toBe("view");
  });

  it("records one audit entry per save with each changed module, then publishes one event per module", async () => {
    const { clock, permissions, published, entries } = setup();

    await permissions.setFor(
      child,
      {
        [FIXTURE_MODULE_KEY]: "none",
        [OTHER_MODULE_KEY]: "view",
        "no-such-module": "edit",
      },
      by,
    );

    expect(entries()).toEqual([
      {
        id: expect.any(String),
        at: clock.now().toISOString(),
        type: "member.permissions-changed",
        details: {
          changes: [
            { module: FIXTURE_MODULE_KEY, before: "view", after: "none" },
            { module: OTHER_MODULE_KEY, before: "none", after: "view" },
          ],
        },
        actor: { kind: "member", memberId: admin.memberId },
        targetMemberId: child.memberId,
        outcome: "succeeded",
        ip: "203.0.113.7",
        userAgent: "test-agent",
      },
    ]);
    expect(published).toEqual([
      expect.objectContaining({
        memberId: child.memberId,
        moduleKey: FIXTURE_MODULE_KEY,
        permission: "none",
        byMemberId: admin.memberId,
        occurredAt: clock.now(),
      }),
      expect.objectContaining({
        memberId: child.memberId,
        moduleKey: OTHER_MODULE_KEY,
        permission: "view",
      }),
    ]);
  });

  it("leaves out an unchanged module, and records and publishes nothing when nothing changes", async () => {
    const { database, clock, permissions, published, entries } = setup();
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    published.length = 0;
    clock.advance({ minutes: 1 });

    await permissions.setFor(
      child,
      { [FIXTURE_MODULE_KEY]: "none", [OTHER_MODULE_KEY]: "view" },
      by,
    );
    expect(entries()[0]?.details).toEqual({
      changes: [{ module: OTHER_MODULE_KEY, before: "none", after: "view" }],
    });
    expect(published.map((event) => event.moduleKey)).toEqual([OTHER_MODULE_KEY]);
    published.length = 0;

    const before = rows(database);
    const answer = await permissions.setFor(
      child,
      { [FIXTURE_MODULE_KEY]: "none", [OTHER_MODULE_KEY]: "view", "no-such-module": "edit" },
      by,
    );

    expect(entries()).toHaveLength(2);
    expect(published).toEqual([]);
    expect(rows(database)).toEqual(before);
    expect(answer).toEqual(permissions.listFor(child));
  });

  it("tells the module, in the change's transaction, when a member's permission becomes none", async () => {
    const calls: { familyId: string; memberId: string | null; inTransaction: boolean }[] = [];
    const database = migratedDatabase();
    const { familyId, permissions } = setup(database, {
      accessLost: ({ familyId: family, memberId }) => {
        calls.push({ familyId: family, memberId, inTransaction: database.sqlite.inTransaction });
      },
    });

    await permissions.setFor(parent, { [FIXTURE_MODULE_KEY]: "view" }, by);
    expect(calls).toEqual([]);
    await permissions.setFor(
      child,
      { [FIXTURE_MODULE_KEY]: "none", [OTHER_MODULE_KEY]: "view" },
      by,
    );
    expect(calls).toEqual([{ familyId, memberId: child.memberId, inTransaction: true }]);
    // Already none: nothing changes, so nothing is lost.
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    expect(calls).toHaveLength(1);
  });

  it("keeps the permission as it was when the module fails to end what it gave out", async () => {
    const { database, permissions, published, entries } = setup(migratedDatabase(), {
      accessLost: () => {
        throw new Error("The module failed");
      },
    });

    await expect(permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by)).rejects.toThrow(
      "The module failed",
    );

    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("view");
    expect(rows(database)).toEqual([]);
    expect(entries()).toEqual([]);
    expect(published).toEqual([]);
  });

  it("tells the module of every change of a member's permission, in the change's transaction, with the new one in force", async () => {
    const calls: { memberId: string; permission: string; inTransaction: boolean }[] = [];
    const database = migratedDatabase();
    const { permissions } = setup(database, {
      permissionChanged: ({ memberId }) => {
        calls.push({
          memberId,
          permission: permissions.permissionFor(child, FIXTURE_MODULE_KEY),
          inTransaction: database.sqlite.inTransaction,
        });
      },
    });

    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "edit" }, by);
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "view" }, by);
    await permissions.setFor(
      child,
      { [FIXTURE_MODULE_KEY]: "view", [OTHER_MODULE_KEY]: "edit" },
      by,
    );

    expect(calls).toEqual([
      { memberId: child.memberId, permission: "none", inTransaction: true },
      { memberId: child.memberId, permission: "edit", inTransaction: true },
      { memberId: child.memberId, permission: "view", inTransaction: true },
    ]);
  });

  it("keeps the permission as it was when the module fails to follow the change", async () => {
    const { database, permissions, published } = setup(migratedDatabase(), {
      permissionChanged: () => {
        throw new Error("The module failed");
      },
    });
    await expect(permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "edit" }, by)).rejects.toThrow(
      "The module failed",
    );

    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("view");
    expect(rows(database)).toEqual([]);
    expect(published).toEqual([]);
  });
});
