import { SHOPPING_LIST_MODULE_KEY, shoppingListSchema } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { LinkProbe } from "../../test-support/link-probe-module.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function linkingFamily() {
  const probe = new LinkProbe();
  const family = await makeFamily({ modules: [...instanceModules, probe.module] });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const owner = await family.makeSignedInMember({ role: "child" });
  const other = await family.makeSignedInMember({ role: "parent" });
  return { family, probe, admin, owner, other };
}

type LinkingFamily = Awaited<ReturnType<typeof linkingFamily>>;

async function send(
  family: Family,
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

async function makeList(
  { family }: LinkingFamily,
  member: SignedInTestMember,
  name: string,
  options: { readonly private?: boolean } = {},
): Promise<string> {
  const made = shoppingListSchema.parse(
    await send(family, member, "POST", "/api/v1/shopping-list/lists", {
      name,
      ...options,
    }),
  );
  return made.id;
}

function resolveFor(
  { probe }: LinkingFamily,
  member: SignedInTestMember,
  itemId: string,
): ReturnType<LinkProbe["resolve"]> {
  return probe.resolve(
    { memberId: member.member.id, role: member.member.role, isAdmin: member.member.isAdmin },
    { module: SHOPPING_LIST_MODULE_KEY, itemId },
  );
}

const notAvailable = { state: "not-available", module: SHOPPING_LIST_MODULE_KEY };

describe("links to shopping lists", () => {
  it("resolves a shared list to its name and path, for any member", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Groceries");

    for (const member of [setup.owner, setup.other]) {
      expect(resolveFor(setup, member, listId)).toEqual({
        state: "available",
        module: SHOPPING_LIST_MODULE_KEY,
        itemId: listId,
        title: "Groceries",
        path: `/shopping-list/${listId}`,
      });
    }
  });

  it("resolves a private list to its owner only, an admin or a Parent being no exception", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Gifts", { private: true });

    expect(resolveFor(setup, setup.owner, listId).state).toBe("available");
    expect(resolveFor(setup, setup.other, listId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.admin, listId)).toEqual(notAvailable);
  });

  it("still resolves an archived list", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Old");
    await send(setup.family, setup.owner, "PUT", `/api/v1/shopping-list/lists/${listId}/archived`);

    expect(resolveFor(setup, setup.other, listId)).toMatchObject({
      state: "available",
      title: "Old",
    });
  });

  it("answers not-available for a deleted list and an unknown id", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Gone");

    await send(setup.family, setup.owner, "DELETE", `/api/v1/shopping-list/lists/${listId}`);

    expect(resolveFor(setup, setup.other, listId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.other, "no-such-list")).toEqual(notAvailable);
  });

  it("answers not-available to a member whose permission is none, and again when it is back", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Groceries");
    const url = `/api/v1/members/${setup.other.member.id}/permissions`;

    await send(setup.family, setup.admin, "PUT", url, {
      permissions: { [SHOPPING_LIST_MODULE_KEY]: "none" },
    });
    expect(resolveFor(setup, setup.other, listId)).toEqual(notAvailable);

    await send(setup.family, setup.admin, "PUT", url, {
      permissions: { [SHOPPING_LIST_MODULE_KEY]: "view" },
    });
    expect(resolveFor(setup, setup.other, listId).state).toBe("available");
  });

  it("answers switched-off while the module is off, and available once it is back on", async () => {
    const setup = await linkingFamily();
    const listId = await makeList(setup, setup.owner, "Groceries");
    const switchTo = async (on: boolean) =>
      send(setup.family, setup.admin, "PUT", `/api/v1/modules/${SHOPPING_LIST_MODULE_KEY}/switch`, {
        on,
      });

    await switchTo(false);
    expect(resolveFor(setup, setup.other, listId)).toEqual({
      state: "switched-off",
      module: SHOPPING_LIST_MODULE_KEY,
    });

    await switchTo(true);
    expect(resolveFor(setup, setup.other, listId).state).toBe("available");
  });
});
