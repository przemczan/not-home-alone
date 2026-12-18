/**
 * The semantic-release config of the app's releases (docs/mobile-app/decisions/0024-app-releases.md),
 * the one both Prepare mobile release and Mobile release work the version out with, so the version
 * the bump pull request writes is the one the release checks. Apart from the server's
 * .releaserc.json: its own tags, `mobile-v<version>`, and only the commits that touched the app.
 */
import { fileURLToPath } from "node:url";
import type { Options } from "semantic-release";
import { TAG_PREFIX } from "../../tools/mobile-release/src/version.ts";

export const mobileReleaseConfig = {
  branches: ["main"],
  tagFormat: `${TAG_PREFIX}\${version}`,
  plugins: [
    [
      fileURLToPath(new URL("mobile-app-commits.ts", import.meta.url)),
      { preset: "conventionalcommits" },
    ],
  ],
} as const satisfies Options;
