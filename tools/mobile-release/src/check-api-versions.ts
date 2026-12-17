// Checks that the server still serves every API version this build of the app speaks, and gives
// them to the release workflow, which names them in the release's notes.
//
//   node --conditions=@nothomealone/source tools/mobile-release/src/check-api-versions.ts
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { apiVersions } from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import { APP_API_VERSIONS_FILE, checkApiVersions, parseAppApiVersions } from "./api-versions.ts";

const USAGE = "Usage: node tools/mobile-release/src/check-api-versions.ts";

/** The `info.version` of each committed OpenAPI file; undefined for a file that isn't there. */
async function openApiInfoVersions(): Promise<Record<string, string | undefined>> {
  const entries = await Promise.all(
    Object.entries(openApiFiles).map(
      async ([version, file]): Promise<[string, string | undefined]> => {
        let text;
        try {
          text = await readFile(file, "utf8");
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            return [version, undefined];
          }
          throw error;
        }
        const parsed: unknown = JSON.parse(text);
        const info: unknown =
          typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "info") : undefined;
        const infoVersion: unknown =
          typeof info === "object" && info !== null ? Reflect.get(info, "version") : undefined;
        // A file without a string info.version counts as a mismatch, not as missing.
        return [version, typeof infoVersion === "string" ? infoVersion : ""];
      },
    ),
  );
  return Object.fromEntries(entries);
}

async function main(): Promise<number> {
  try {
    parseArgs({ allowPositionals: false, strict: true });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const kotlin = await readFile(join(process.cwd(), APP_API_VERSIONS_FILE), "utf8");
  const appVersions = parseAppApiVersions(kotlin);
  const problems = checkApiVersions(appVersions, apiVersions, await openApiInfoVersions());
  if (problems.length > 0) {
    process.stderr.write(problems.map((problem) => `${problem}\n`).join(""));
    return 1;
  }
  const joined = appVersions.join(", ");
  process.stdout.write(`API versions the app speaks: ${joined}\n`);
  const output = process.env["GITHUB_OUTPUT"];
  if (output !== undefined && output !== "") await appendFile(output, `api_versions=${joined}\n`);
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
