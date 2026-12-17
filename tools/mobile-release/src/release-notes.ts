// Writes the GitHub release's notes of an app release: what changed, the API versions it speaks,
// its files and how to check them.
//
//   node tools/mobile-release/src/release-notes.ts --version 1.2.3 --api-versions "v1"
//     --repository owner/repo --output file
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { changelogPath } from "./changelog.ts";
import { readReleaseCertificate } from "./release-certificate.ts";
import { formatVersion, parseVersion, versionCodeOf } from "./version.ts";

const USAGE =
  "Usage: node tools/mobile-release/src/release-notes.ts --version <version> " +
  '--api-versions "v1, v2" --repository <owner/repo> --output <file>';

/** The release's notes in Markdown. */
export function releaseNotes(options: {
  readonly version: string;
  readonly changelog: string;
  readonly apiVersions: string;
  readonly repository: string;
  readonly certificate: string;
}): string {
  const name = `nothomealone-${options.version}`;
  return [
    options.changelog.trim(),
    "",
    `Speaks API versions: ${options.apiVersions}`,
    "",
    "## Files",
    "",
    `- \`${name}.apk\`: the signed APK, to install directly`,
    `- \`${name}.aab\`: the bundle uploaded to Google Play`,
    "- `SHA256SUMS` and `SHA256SUMS.sig`: the files' checksums, signed with the release key as the server's releases are",
    "",
    `Release certificate SHA-256: \`${options.certificate}\``,
    "",
    `How to check a release: https://github.com/${options.repository}/blob/main/docs/mobile-app/releasing.md#checking-a-release`,
    "",
  ].join("\n");
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        version: { type: "string" },
        "api-versions": { type: "string" },
        repository: { type: "string" },
        output: { type: "string" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const { version, repository, output } = values;
  const apiVersions = values["api-versions"];
  if (
    version === undefined ||
    apiVersions === undefined ||
    repository === undefined ||
    output === undefined
  ) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const root = process.cwd();
  const parsed = parseVersion(version);
  const changelog = await readFile(
    join(root, changelogPath("en-US", versionCodeOf(parsed))),
    "utf8",
  );
  const notes = releaseNotes({
    version: formatVersion(parsed),
    changelog,
    apiVersions,
    repository,
    certificate: await readReleaseCertificate(root),
  });
  await writeFile(output, notes);
  process.stdout.write(`Wrote ${output}\n`);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
