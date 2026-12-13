import { describe, expect, it } from "vitest";
import {
  composePull,
  composeUp,
  oneLiner,
  recover,
  stepIndex,
  updateFromUiOn,
} from "./update-commands.ts";

describe("the update commands", () => {
  it("are the ones the install methods run", () => {
    expect(updateFromUiOn).toBe("sudo nothomealone update-from-ui on");
    expect(recover).toBe("sudo nothomealone update-recover");
    expect(composePull).toBe("docker compose pull");
    expect(composeUp).toBe("docker compose up -d");
  });

  it("builds the one-liner from the repository", () => {
    expect(oneLiner("family-apps/nothomealone")).toBe(
      "curl -fsSL https://github.com/family-apps/nothomealone/releases/latest/download/install.sh | sudo bash",
    );
  });
});

describe("stepIndex", () => {
  it("numbers the steps of a run from 1 to 5", () => {
    expect(
      (["downloading", "checking", "backing-up", "installing", "restarting"] as const).map((step) =>
        stepIndex(step),
      ),
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it("gives rolling back no number", () => {
    expect(stepIndex("rolling-back")).toBeNull();
  });
});
