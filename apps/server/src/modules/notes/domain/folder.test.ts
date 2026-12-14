import { describe, expect, it } from "vitest";
import { FolderNotFound, InvalidFolder } from "./errors.ts";
import { changed, newFolder, ownFolder, type Folder } from "./folder.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const later = new Date(at.getTime() + 1000);

function folder(name = "Home", colour = "blue"): Folder {
  return newFolder({
    id: "folder",
    familyId: "family",
    memberId: "owner",
    details: { name, colour },
    at,
  });
}

describe("a folder", () => {
  it("has its name trimmed, a colour, and belongs to the member who made it", () => {
    expect(folder("  Recipes  ", "green")).toEqual({
      id: "folder",
      familyId: "family",
      memberId: "owner",
      name: "Recipes",
      colour: "green",
      createdAt: at,
      updatedAt: at,
    });
  });

  it.each(["", "   ", "x".repeat(41)])("refuses the name %j", (name) => {
    expect(() => folder(name)).toThrow(InvalidFolder);
  });

  it("takes a name of 40 characters", () => {
    expect(folder("x".repeat(40)).name).toHaveLength(40);
  });

  it("refuses a colour that isn't a member colour", () => {
    expect(() => folder("Home", "black")).toThrow(InvalidFolder);
  });

  it("is renamed and recoloured", () => {
    expect(changed(folder(), { name: " Work ", colour: "pink" }, later)).toEqual({
      ...folder(),
      name: "Work",
      colour: "pink",
      updatedAt: later,
    });
  });

  it("is found only by its own member", () => {
    expect(ownFolder(folder(), "owner")).toEqual(folder());
    expect(() => ownFolder(folder(), "other")).toThrow(FolderNotFound);
    expect(() => ownFolder(undefined, "owner")).toThrow(FolderNotFound);
  });
});
