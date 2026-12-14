import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseSums, sha256OfFile } from "./checksums.ts";
import { loadPinnedKeys } from "./keys.ts";
import { verifySums } from "./signing.ts";

// The update helper carries its own copy of the verify side, as it may import nothing outside its
// package; both must accept this one committed release, signed by a pinned and an unpinned key.
const fixture = fileURLToPath(
  new URL("../../packages/update-helper/src/release/fixtures/signed-release/", import.meta.url),
);

describe("the update helper's signed fixture", () => {
  it("verifies with the release scripts' own code", async () => {
    const keys = await loadPinnedKeys(join(fixture, "release-signing-keys"));
    const sums = await readFile(join(fixture, "SHA256SUMS"));
    const signatures = await readFile(join(fixture, "SHA256SUMS.sig"), "utf8");

    expect(keys.map((key) => key.role)).toEqual(["active"]);
    expect(signatures.trimEnd().split("\n")).toHaveLength(2);
    expect(verifySums(sums, signatures, keys)).toEqual(keys.map((key) => key.id));
    expect(parseSums(sums.toString("utf8"))).toEqual([
      {
        name: "nothomealone-1.2.3-linux-x64.tar.gz",
        sha256: await sha256OfFile(join(fixture, "nothomealone-1.2.3-linux-x64.tar.gz")),
      },
    ]);
  });
});
