import { describe, expect, it } from "vitest";
import { goingOffWith, requiredOff } from "./module-requirements.ts";

const module = (key: string, on: boolean, requires: readonly string[] = []) => ({
  key,
  on,
  requires: [...requires],
});

describe("a module's required modules", () => {
  it("are those it requires that are off", () => {
    const tasks = module("tasks", false);
    const notes = module("notes", true);
    const rewards = module("rewards", false, ["tasks", "notes"]);

    expect(requiredOff(rewards, [tasks, notes, rewards])).toEqual([tasks]);
    expect(requiredOff(notes, [tasks, notes, rewards])).toEqual([]);
  });
});

describe("the modules going off with one", () => {
  it("are those on that require it, transitively, in the modules' order", () => {
    const modules = [
      module("badges", true, ["rewards"]),
      module("tasks", true),
      module("rewards", true, ["tasks"]),
      module("notes", true),
    ];

    expect(goingOffWith("tasks", modules).map((each) => each.key)).toEqual(["badges", "rewards"]);
  });

  it("leave out those already off, and none go off with a module nothing requires", () => {
    const modules = [module("tasks", true), module("rewards", false, ["tasks"])];

    expect(goingOffWith("tasks", modules)).toEqual([]);
    expect(goingOffWith("rewards", modules)).toEqual([]);
  });
});
