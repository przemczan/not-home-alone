import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { BootstrapError, readBootstrapTemplate, renderBootstrap } from "./bootstrap.ts";
import { newTestKey } from "./test-keys.ts";

const active = newTestKey("active");
const backup = newTestKey("backup");

const TEMPLATE = 'REPOSITORY="@@REPOSITORY@@"\nPINNED_KEYS=(@@PINNED_KEYS@@\n)\n';

function bashSyntaxCheck(script: string): { status: number | null; stderr: string } {
  const ran = spawnSync("bash", ["-n"], { input: script, encoding: "utf8" });
  return { status: ran.status, stderr: ran.stderr };
}

describe("renderBootstrap", () => {
  it("writes in the repository and one id and PEM pair per key", () => {
    const rendered = renderBootstrap(TEMPLATE, [active, backup], "owner/repo");

    expect(rendered).toBe(
      'REPOSITORY="owner/repo"\nPINNED_KEYS=(' +
        `\n  '${active.id}' '${active.publicPem.trimEnd()}'` +
        `\n  '${backup.id}' '${backup.publicPem.trimEnd()}'` +
        "\n)\n",
    );
  });

  it("renders an empty array with no keys", () => {
    expect(renderBootstrap(TEMPLATE, [], "owner/repo")).toBe(
      'REPOSITORY="owner/repo"\nPINNED_KEYS=(\n)\n',
    );
  });

  it.each(["owner", "owner/repo/extra", "own er/repo", "owner/repo'; rm -rf /", ""])(
    "refuses the repository %j",
    (repository) => {
      expect(() => renderBootstrap(TEMPLATE, [active], repository)).toThrow(BootstrapError);
    },
  );

  it("refuses a placeholder left over", () => {
    expect(() => renderBootstrap(`${TEMPLATE}# @@OTHER@@\n`, [active], "owner/repo")).toThrow(
      "still holds @@OTHER@@",
    );
  });

  it("renders the real template with nothing left over, as valid bash", async () => {
    const template = await readBootstrapTemplate();

    for (const keys of [[active, backup], []]) {
      const rendered = renderBootstrap(template, keys, "owner/repo");

      expect(rendered).not.toContain("@@");
      expect(bashSyntaxCheck(rendered)).toEqual({ status: 0, stderr: "" });
    }
    expect(renderBootstrap(template, [active], "owner/repo")).toContain(
      'readonly REPOSITORY="owner/repo"',
    );
  });

  it("ends the real template with main, so a download cut short runs nothing", async () => {
    const lines = (await readBootstrapTemplate()).trimEnd().split("\n");

    expect(lines.at(-1)).toBe('main "$@"');
  });
});
