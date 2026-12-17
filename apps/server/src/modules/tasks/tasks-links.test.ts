import {
  TASKS_MODULE_KEY,
  taskSchema,
  type Permission,
  type ResolvedLink,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { LinkProbe } from "../../test-support/link-probe-module.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

interface LinkingFamily {
  readonly family: Family;
  readonly probe: LinkProbe;
  readonly admin: SignedInTestMember;
  readonly owner: SignedInTestMember;
  readonly other: SignedInTestMember;
}

/** A family on the instance's modules and the link probe, which stands in for a module that links. */
async function linkingFamily(): Promise<LinkingFamily> {
  const probe = new LinkProbe();
  const family = await makeFamily({ modules: [...instanceModules, probe.module] });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const owner = await family.makeSignedInMember({ role: "parent" });
  const other = await family.makeSignedInMember({ role: "child" });
  return { family, probe, admin, owner, other };
}

async function send(
  { family }: LinkingFamily,
  member: SignedInTestMember,
  method: "POST" | "PUT" | "DELETE",
  url: string,
  payload?: object,
): Promise<unknown> {
  const response = await family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.body === "" ? undefined : response.json();
}

async function makeTask(
  setup: LinkingFamily,
  member: SignedInTestMember,
  task: { readonly title: string; readonly private?: boolean },
): Promise<string> {
  const made = taskSchema.parse(await send(setup, member, "POST", "/api/v1/tasks", task));
  return made.id;
}

async function setPermission(
  setup: LinkingFamily,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await send(setup, setup.admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
    permissions: { [TASKS_MODULE_KEY]: permission },
  });
}

function resolveFor(
  { probe }: LinkingFamily,
  member: SignedInTestMember,
  itemId: string,
): ResolvedLink {
  return probe.resolve(
    { memberId: member.member.id, role: member.member.role, isAdmin: member.member.isAdmin },
    { module: TASKS_MODULE_KEY, itemId },
  );
}

function available(taskId: string, title: string): ResolvedLink {
  return {
    state: "available",
    module: TASKS_MODULE_KEY,
    itemId: taskId,
    title,
    path: `/tasks/${taskId}`,
  };
}

const notAvailable: ResolvedLink = { state: "not-available", module: TASKS_MODULE_KEY };

describe("links to tasks", () => {
  it("resolves a shared task to its title and path, for any member", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Tidy up" });

    for (const member of [setup.owner, setup.other]) {
      expect(resolveFor(setup, member, taskId)).toEqual(available(taskId, "Tidy up"));
    }
  });

  it("resolves a private task for its owner alone", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Mine", private: true });

    expect(resolveFor(setup, setup.owner, taskId)).toEqual(available(taskId, "Mine"));
    expect(resolveFor(setup, setup.other, taskId)).toEqual(notAvailable);
    // An admin sees no one else's private task either (docs/tasks/decisions/0007-private-tasks.md).
    expect(resolveFor(setup, setup.admin, taskId)).toEqual(notAvailable);
  });

  it("still resolves a done task, as its screen still opens", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Tidy up" });

    await send(setup, setup.owner, "PUT", `/api/v1/tasks/${taskId}/done`);

    expect(resolveFor(setup, setup.other, taskId)).toEqual(available(taskId, "Tidy up"));
  });

  it("answers not-available for a deleted task and an unknown id", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Gone" });

    await send(setup, setup.owner, "DELETE", `/api/v1/tasks/${taskId}`);

    expect(resolveFor(setup, setup.other, taskId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.other, "no-such-task")).toEqual(notAvailable);
  });

  it("answers not-available to a member whose permission is none, and again when it is back", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Tidy up" });

    await setPermission(setup, setup.other, "none");
    expect(resolveFor(setup, setup.other, taskId)).toEqual(notAvailable);

    await setPermission(setup, setup.other, "view");
    expect(resolveFor(setup, setup.other, taskId)).toEqual(available(taskId, "Tidy up"));
  });

  it("answers switched-off while tasks is off, and available once it is back on", async () => {
    const setup = await linkingFamily();
    const taskId = await makeTask(setup, setup.owner, { title: "Tidy up" });
    // Switching tasks off switches rewards, which needs it, off too
    // (docs/modules/decisions/0016-required-modules.md); links to tasks don't care.
    const switchTo = async (on: boolean): Promise<unknown> =>
      send(setup, setup.admin, "PUT", `/api/v1/modules/${TASKS_MODULE_KEY}/switch`, { on });

    await switchTo(false);
    expect(resolveFor(setup, setup.other, taskId)).toEqual({
      state: "switched-off",
      module: TASKS_MODULE_KEY,
    });

    await switchTo(true);
    expect(resolveFor(setup, setup.other, taskId)).toEqual(available(taskId, "Tidy up"));
  });
});
