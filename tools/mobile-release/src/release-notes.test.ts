import { describe, expect, it } from "vitest";
import { releaseNotes } from "./release-notes.ts";

describe("releaseNotes", () => {
  it("gives the changelog, API versions, files, certificate and how to check them", () => {
    const certificate = "3f2a".repeat(16);
    expect(
      releaseNotes({
        version: "1.2.3",
        changelog: "New:\n• Show the week\n",
        apiVersions: "v1, v2",
        repository: "family/nothomealone",
        certificate,
      }),
    ).toBe(
      [
        "New:",
        "• Show the week",
        "",
        "Speaks API versions: v1, v2",
        "",
        "## Files",
        "",
        "- `nothomealone-1.2.3.apk`: the signed APK, to install directly",
        "- `nothomealone-1.2.3.aab`: the bundle uploaded to Google Play",
        "- `SHA256SUMS` and `SHA256SUMS.sig`: the files' checksums, signed with the release key as the server's releases are",
        "",
        `Release certificate SHA-256: \`${certificate}\``,
        "",
        "How to check a release: https://github.com/family/nothomealone/blob/main/docs/mobile-app/releasing.md#checking-a-release",
        "",
      ].join("\n"),
    );
  });
});
