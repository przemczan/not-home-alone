import { describe, expect, it } from "vitest";
import { main, USAGE, type HelperCommands } from "./main.ts";

function commands(ran: string[]): HelperCommands {
  const command = (name: string, exitCode: number) => () => {
    ran.push(name);
    return Promise.resolve(exitCode);
  };
  return {
    verify: command("verify", 0),
    apply: command("apply", 1),
    recover: command("recover", 0),
    checkInstaller: (folder) => {
      ran.push(`check-installer ${folder}`);
      return Promise.resolve(0);
    },
    gitCheck: command("git-check", 0),
    build: command("build", 1),
    switch: command("switch", 0),
  };
}

describe("main", () => {
  it.each([
    [["verify"], "verify", 0],
    [["apply"], "apply", 1],
    [["recover"], "recover", 0],
    [["check-installer", "/root/update"], "check-installer /root/update", 0],
    [["git-check"], "git-check", 0],
    [["build"], "build", 1],
    [["switch"], "switch", 0],
  ] as const)("runs %j and answers its exit code", async (args, name, exitCode) => {
    const ran: string[] = [];

    expect(await main(args, commands(ran), () => {})).toBe(exitCode);
    expect(ran).toEqual([name]);
  });

  it.each([
    [[]],
    [["update"]],
    [["verify", "now"]],
    [["--help"]],
    [["check-installer"]],
    [["check-installer", ""]],
    [["check-installer", "/root/update", "x64"]],
    [["build", "main"]],
    [["switch", "main"]],
    [["git-check", "https://example.com/owner/repo.git"]],
  ])("prints the usage and exits 2 for %j, running nothing", async (args) => {
    const ran: string[] = [];
    const errors: string[] = [];

    expect(await main(args, commands(ran), (line) => errors.push(line))).toBe(2);
    expect(ran).toEqual([]);
    expect(errors).toEqual([USAGE]);
  });

  it("exits 1 and prints the error when a command throws", async () => {
    const errors: string[] = [];
    const failing: HelperCommands = {
      ...commands([]),
      apply: () => Promise.reject(new Error("disk gone")),
    };

    expect(await main(["apply"], failing, (line) => errors.push(line))).toBe(1);
    expect(errors.join("\n")).toContain("disk gone");
  });
});
