import { describe, expect, it } from "vitest";
import { actionsOf, audienceOf, canSee, type DocumentReader } from "./access.ts";
import type { DocumentSharing } from "./document.ts";

const reader = (memberId: string, more: Partial<DocumentReader> = {}): DocumentReader => ({
  memberId,
  role: "parent",
  isAdmin: false,
  permission: "edit",
  ...more,
});
const sharedAs = (sharing: DocumentSharing) => ({ ownerId: "anna", sharing });
const chosen = sharedAs({ kind: "chosen", memberIds: ["ola"] });

describe("who sees a document", () => {
  it("shows a private one to its owner alone, never to a Parent who is an admin", () => {
    const secret = sharedAs({ kind: "private" });
    expect(canSee(secret, reader("anna", { role: "child" }))).toBe(true);
    expect(canSee(secret, reader("tomek", { isAdmin: true }))).toBe(false);
  });

  it("shows a chosen member's to them, and not once their permission is none", () => {
    expect(canSee(chosen, reader("ola", { permission: "view" }))).toBe(true);
    expect(canSee(chosen, reader("ola", { permission: "none" }))).toBe(false);
    expect(canSee(chosen, reader("tomek", { isAdmin: true }))).toBe(false);
  });

  it("sends its events to those it is shown to", () => {
    const family = ["anna", "ola", "tomek"];
    expect(audienceOf("anna", chosen.sharing, family)).toEqual(["anna", "ola"]);
    expect(audienceOf("anna", { kind: "family" }, family)).toEqual(family);
    // A removed owner is no longer in the family.
    expect(audienceOf("marek", chosen.sharing, family)).toEqual(["ola"]);
  });
});

describe("what a member may do with a document", () => {
  const family = sharedAs({ kind: "family" });

  it("lets edit change it, only the owner share it, and a Parent delete it", () => {
    expect(actionsOf(family, reader("anna"), false)).toEqual({
      edit: true,
      share: true,
      remind: true,
      makePrivate: true,
      delete: true,
    });
    expect(actionsOf(family, reader("tomek"), false)).toEqual({
      edit: true,
      share: false,
      remind: false,
      makePrivate: false,
      delete: true,
    });
    expect(actionsOf(family, reader("ola", { role: "child" }), false).delete).toBe(false);
  });

  it("allows nothing with view, on a document of one's own too", () => {
    const nothing = { edit: false, share: false, remind: false, makePrivate: false, delete: false };
    expect(actionsOf(family, reader("anna", { permission: "view" }), false)).toEqual(nothing);
  });

  it("lets whoever sees it with edit stand in for a removed owner, but not make it private", () => {
    expect(actionsOf(chosen, reader("ola", { role: "child" }), true)).toEqual({
      edit: true,
      share: true,
      remind: true,
      makePrivate: false,
      delete: true,
    });
    expect(actionsOf(chosen, reader("tomek", { isAdmin: true }), true).delete).toBe(false);
  });
});
