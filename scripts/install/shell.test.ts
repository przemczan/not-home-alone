import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bootstrapScript, installerScript, wrapperScript } from "./harness.ts";

const scripts = [installerScript, bootstrapScript, wrapperScript];

const onPath = (name: string) =>
  (process.env["PATH"] ?? "")
    .split(":")
    .some((folder) => folder !== "" && existsSync(join(folder, name)));

describe("the shell scripts", () => {
  it.each(scripts)("%s parses with bash -n", (script) => {
    const ran = spawnSync("bash", ["-n", script], { encoding: "utf8" });

    expect(ran.status, ran.stderr).toBe(0);
  });

  it.skipIf(!onPath("shellcheck")).each(scripts)("%s passes shellcheck -S warning", (script) => {
    const ran = spawnSync("shellcheck", ["-S", "warning", script], { encoding: "utf8" });

    expect(ran.status, ran.stdout).toBe(0);
  });
});
