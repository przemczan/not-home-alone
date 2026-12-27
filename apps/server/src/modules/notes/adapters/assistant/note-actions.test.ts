import type { Note } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  listActions,
  requestAs,
  type ConnectedAssistant,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";

let family: Family;
let parent: SignedInTestMember;
let otherParent: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily();
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent);
  assistant = await connectAssistant(family, parent, { modules: ["notes"] });
});
afterEach(async () => {
  await family.close();
});

async function noteNow(noteId: unknown): Promise<Note> {
  return (
    await requestAs(family, parent, "GET", `/api/v1/notes/notes/${String(noteId)}`)
  ).json<Note>();
}

it("adds a private note, once when the call is sent again", async () => {
  const asked = { title: "Trip", checklist: ["Passports"] };
  const added = await callAction(family, assistant, "add_note", asked);
  expect(await callAction(family, assistant, "add_note", asked)).toEqual(added);
  expect(added).toEqual({ id: added["id"], link: `${family.origin}/notes/${String(added["id"])}` });
  expect(await noteNow(added["id"])).toMatchObject({ title: "Trip", shared: false });
  expect(await callAction(family, assistant, "read", { kind: "note", id: added["id"] })).toEqual(
    expect.objectContaining({
      private: true,
      writtenBy: "connection",
      items: [expect.objectContaining({ text: "Passports", ticked: false })],
    }),
  );
});

it("adds at the end of a note, keeping the earlier text and its version", async () => {
  const { id } = await callAction(family, assistant, "add_note", { text: "# Menu\n- Soup" });
  family.clock.advance({ minutes: 11 });
  const asked = { id, text: "Cake", checklist: ["Buy eggs"] };
  await callAction(family, assistant, "add_to_note", asked);
  await callAction(family, assistant, "add_to_note", asked);

  expect(await noteNow(id)).toMatchObject({ text: "# Menu\n- Soup\n\nCake", version: 2 });
  const read = await callAction(family, assistant, "read", { kind: "note", id });
  expect(read["text"]).toBe("# Menu\n- Soup\n\nCake\n\n- [ ] Buy eggs");
  const versions = await requestAs(
    family,
    parent,
    "GET",
    `/api/v1/notes/notes/${String(id)}/versions`,
  );
  expect(versions.json<{ versions: unknown[] }>().versions).toHaveLength(2);

  const tooLong = await callAction(family, assistant, "add_to_note", {
    id,
    text: "a".repeat(100_000),
  });
  expect(tooLong.refused).toContain("at most");
  const found = await callAction(family, assistant, "find", { words: "eggs" });
  expect(found["items"]).toEqual([expect.objectContaining({ kind: "note", id })]);
});

it("can't find, read or add to another member's private note", async () => {
  const { id } = await callAction(family, assistant, "add_note", { title: "Surprise" });
  const own = await connectAssistant(family, otherParent, { modules: ["notes"] });
  expect(await callAction(family, own, "find", { words: "surprise" })).toEqual({ items: [] });
  for (const [name, input] of [
    ["read", { kind: "note", id }],
    ["add_to_note", { id, text: "Seen" }],
    ["add_to_note", { id, checklist: ["Seen"] }],
  ] as const) {
    expect((await callAction(family, own, name, input)).refused, name).toContain("no such");
  }
  expect((await noteNow(id)).text).toBe("");
});

it("offers no adds to a member who only views notes", async () => {
  const changed = await requestAs(
    family,
    parent,
    "PUT",
    `/api/v1/members/${otherParent.member.id}/permissions`,
    { permissions: { notes: "view" } },
  );
  expect(changed.statusCode, changed.body).toBe(200);
  const own = await connectAssistant(family, otherParent, { modules: ["notes"] });
  const offered = (await listActions(family, own)).map(({ name }) => name);
  expect(offered).toContain("read");
  expect(offered).not.toContain("add_note");
  expect(offered).not.toContain("add_to_note");
});
