import { NOTES_MODULE_KEY, noteSchema } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { LinkProbe } from "../../test-support/link-probe-module.ts";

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

async function makeNote(
  { family }: LinkingFamily,
  member: SignedInTestMember,
  note: { readonly title: string; readonly text?: string },
  shared: boolean,
): Promise<string> {
  const made = noteSchema.parse(
    await send(family, member, "POST", "/api/v1/notes/notes", {
      title: note.title,
      text: note.text ?? "",
    }),
  );
  if (shared) await send(family, member, "PUT", `/api/v1/notes/notes/${made.id}/shared`);
  return made.id;
}

function resolveFor(
  { probe }: LinkingFamily,
  member: SignedInTestMember,
  itemId: string,
): ReturnType<LinkProbe["resolve"]> {
  return probe.resolve(
    { memberId: member.member.id, role: member.member.role, isAdmin: member.member.isAdmin },
    { module: NOTES_MODULE_KEY, itemId },
  );
}

const notAvailable = { state: "not-available", module: NOTES_MODULE_KEY };

describe("links to notes", () => {
  it("resolves a shared note to its title and path, for any member", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Holiday plans" }, true);

    for (const member of [setup.owner, setup.other]) {
      expect(resolveFor(setup, member, noteId)).toEqual({
        state: "available",
        module: NOTES_MODULE_KEY,
        itemId: noteId,
        title: "Holiday plans",
        path: `/notes/${noteId}`,
      });
    }
  });

  it("answers not-available for a private note, its owner included", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Secret" }, false);

    expect(resolveFor(setup, setup.other, noteId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.owner, noteId)).toEqual(notAvailable);
  });

  it("answers not-available once a shared note is made private again, to its owner too", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Shared" }, true);
    expect(resolveFor(setup, setup.owner, noteId).state).toBe("available");

    await send(setup.family, setup.owner, "DELETE", `/api/v1/notes/notes/${noteId}/shared`);

    expect(resolveFor(setup, setup.owner, noteId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.other, noteId)).toEqual(notAvailable);
  });

  it("answers not-available for a deleted note and an unknown id", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Gone" }, true);

    await send(setup.family, setup.owner, "DELETE", `/api/v1/notes/notes/${noteId}`);

    expect(resolveFor(setup, setup.other, noteId)).toEqual(notAvailable);
    expect(resolveFor(setup, setup.other, "no-such-note")).toEqual(notAvailable);
  });

  it("answers not-available to a member whose permission is none, and again when it is back", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Shared" }, true);

    await send(
      setup.family,
      setup.admin,
      "PUT",
      `/api/v1/members/${setup.other.member.id}/permissions`,
      {
        permissions: { [NOTES_MODULE_KEY]: "none" },
      },
    );
    expect(resolveFor(setup, setup.other, noteId)).toEqual(notAvailable);

    await send(
      setup.family,
      setup.admin,
      "PUT",
      `/api/v1/members/${setup.other.member.id}/permissions`,
      {
        permissions: { [NOTES_MODULE_KEY]: "view" },
      },
    );
    expect(resolveFor(setup, setup.other, noteId).state).toBe("available");
  });

  it("answers switched-off while the module is off, and available once it is back on", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(setup, setup.owner, { title: "Shared" }, true);
    const switchTo = async (on: boolean) =>
      send(setup.family, setup.admin, "PUT", `/api/v1/modules/${NOTES_MODULE_KEY}/switch`, { on });

    await switchTo(false);
    expect(resolveFor(setup, setup.other, noteId)).toEqual({
      state: "switched-off",
      module: NOTES_MODULE_KEY,
    });

    await switchTo(true);
    expect(resolveFor(setup, setup.other, noteId).state).toBe("available");
  });

  it("titles a note with no title by the first line of its text", async () => {
    const setup = await linkingFamily();
    const noteId = await makeNote(
      setup,
      setup.owner,
      { title: "", text: "\n## Packing list\n- socks" },
      true,
    );

    expect(resolveFor(setup, setup.other, noteId)).toMatchObject({
      state: "available",
      title: "Packing list",
    });
  });
});
