import { afterEach, describe, expect, it } from "vitest";
import {
  MACHINE_COMMIT,
  scriptInstallMachine,
  type TestMachine,
} from "../../test-support/update-machine.ts";
import { readRunningRelease } from "./release-root.ts";

const machines: TestMachine[] = [];

afterEach(async () => {
  await Promise.all(machines.splice(0).map((machine) => machine.remove()));
});

async function installedMachine(
  options: Parameters<typeof scriptInstallMachine>[0],
): Promise<TestMachine> {
  const made = await scriptInstallMachine(options);
  machines.push(made);
  return made;
}

describe("readRunningRelease", () => {
  it("reads a release's commit, and no branch", async () => {
    const { release } = await installedMachine({ version: "1.25.0", architecture: "x64" });

    expect(release).toMatchObject({ commit: MACHINE_COMMIT, branch: null, scriptInstall: true });
  });

  it("reads a development build's commit and branch, and outside git mode never takes it for a script install", async () => {
    const { release } = await installedMachine({
      version: "1.25.1-dev+0123456",
      architecture: "x64",
      branch: "feature/week",
    });

    expect(release).toMatchObject({
      commit: MACHINE_COMMIT,
      branch: "feature/week",
      scriptInstall: false,
    });
  });

  it("takes a development build for a script install in git mode", async () => {
    const { release } = await installedMachine({
      version: "1.25.1-dev+0123456",
      architecture: "x64",
      branch: "feature/week",
      gitMode: true,
    });

    expect(release).toMatchObject({ branch: "feature/week", scriptInstall: true });
  });

  it("ignores a COMMIT or BRANCH that isn't valid, and has neither without a release", async () => {
    const { release } = await installedMachine({
      version: "1.25.0",
      architecture: "x64",
      commit: "abc1234",
      branch: "../main",
    });
    expect(release).toMatchObject({ commit: null, branch: null });

    expect(readRunningRelease({ releaseRoot: undefined, release: "dev" })).toMatchObject({
      commit: null,
      branch: null,
    });
  });
});
