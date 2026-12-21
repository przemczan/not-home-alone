import { writeFile } from "node:fs/promises";
import { ProtocolError } from "@nothomealone/update-helper";
import { afterEach, describe, expect, it } from "vitest";
import { silentLogger } from "../../test-support/test-app.ts";
import { FakeSystemctl, scriptInstallMachine } from "../../test-support/update-machine.ts";
import { GitSource } from "./git-source.ts";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

describe("GitSource.readHead", () => {
  it("refuses a head.json out of form", async () => {
    const machine = await scriptInstallMachine({
      version: "1.3.0-dev+0123456",
      architecture: "x64",
      gitMode: true,
    });
    cleanups.push(() => machine.remove());
    const source = new GitSource({
      paths: machine.paths,
      systemctl: new FakeSystemctl().run,
      logger: silentLogger,
      startingBranch: "main",
    });
    expect(await source.readHead()).toBeNull();

    await writeFile(
      machine.paths.headFile,
      JSON.stringify({ commit: "not a sha", branch: "main", version: null, checkedAt: "now" }),
    );

    await expect(source.readHead()).rejects.toThrow(ProtocolError);
  });
});
