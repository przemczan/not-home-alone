import { describe, expect, it } from "vitest";
import { coloursOf, memberColoursOf, ofMembers } from "./member-colours.ts";

// The family in the order its members were added.
const colours = memberColoursOf([
  { id: "ann", colour: "red", customColour: null },
  { id: "bob", colour: "orange", customColour: null },
  { id: "cid", colour: "yellow", customColour: null },
]);

const owned = (ownerId: string, participantIds: string[] = []) => ({ ownerId, participantIds });

describe("an occurrence's colours", () => {
  it("is the first participant's in family order, with a dot for each", () => {
    expect(coloursOf(owned("ann", ["cid", "bob"]), colours)).toEqual({
      colour: "orange",
      dots: ["orange", "yellow"],
    });
  });

  it("is the owner's when nobody takes part", () => {
    expect(coloursOf(owned("cid"), colours)).toEqual({ colour: "yellow", dots: ["yellow"] });
  });

  it("is none for a member not known", () => {
    expect(coloursOf(owned("ann", ["zed"]), colours)).toEqual({ colour: null, dots: [] });
  });
});

describe("the member filter", () => {
  const swimming = owned("ann", ["bob"]);
  const dentist = owned("cid");
  const dinner = owned("ann", ["ann", "cid"]);
  const all = [swimming, dentist, dinner];

  it("keeps everything with nobody picked", () => {
    expect(ofMembers(all, [])).toBe(all);
  });

  it("keeps the events a picked member takes part in", () => {
    expect(ofMembers(all, ["bob"])).toEqual([swimming]);
  });

  it("keeps an owner's events only when nobody takes part", () => {
    expect(ofMembers(all, ["cid"])).toEqual([dentist, dinner]);
    expect(ofMembers(all, ["ann"])).toEqual([dinner]);
  });

  it("keeps the events of any member picked", () => {
    expect(ofMembers(all, ["bob", "cid"])).toEqual(all);
  });
});
