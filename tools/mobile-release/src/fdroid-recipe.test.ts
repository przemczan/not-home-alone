import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readReleaseCertificate } from "./release-certificate.ts";
import { parseVersion, tagOf } from "./version.ts";

const root = join(import.meta.dirname, "../../..");
const recipe = await readFile(
  join(root, "apps/mobile/fdroid/com.notnullsoft.nothomealone.yml"),
  "utf8",
);

/** A top-level `Key: value` of the recipe. */
function field(key: string): string | undefined {
  return new RegExp(`^${key}: (.+)$`, "m").exec(recipe)?.[1];
}

describe("the F-Droid recipe", () => {
  it("pins the committed release certificate", async () => {
    expect(field("AllowedAPKSigningKeys")).toBe(await readReleaseCertificate(root));
  });

  it("publishes our signed APK from the mobile-v release", () => {
    expect(field("Binaries")).toMatch(
      /^https:\/\/github\.com\/[\w.-]+\/nothomealone\/releases\/download\/mobile-v%v\/nothomealone-%v\.apk$/,
    );
  });

  it("builds the fdroid flavor of the app module", () => {
    expect(recipe).toMatch(/^ {4}subdir: apps\/mobile\/androidApp$/m);
    expect(recipe).toMatch(/^ {4}gradle:\n {6}- fdroid$/m);
  });

  it("follows the app's tags and versions", () => {
    expect(field("UpdateCheckMode")).toBe("Tags ^mobile-v");
    expect(field("AutoUpdateMode")).toBe("Version");
  });

  it("finds a release's tag and never a beta's", () => {
    const tags = new RegExp(field("UpdateCheckMode")?.replace(/^Tags /, "") ?? "");
    expect(tagOf(parseVersion("0.11.0"))).toMatch(tags);
    expect(tagOf(parseVersion("0.11.0-beta.1"))).not.toMatch(tags);
  });
});
