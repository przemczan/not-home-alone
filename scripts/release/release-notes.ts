// Writes the title and notes of a release that carries both apps
// (docs/installation/decisions/0025-one-release-for-both-apps.md): for each app, its version and either
// what changed since its last release or the release whose files it carries unchanged; then the
// files and how to check them. Run on the commit Release tags, with every tag fetched.
//
//   node --conditions=@nothomealone/source scripts/release/release-notes.ts --web-version 1.2.3 [--web-from <tag>]
//     --mobile-version 0.4.0 [--mobile-from <tag>] [--api-versions "v1"] [--beta]
//     --repository owner/repo --title-output <file> --output <file>
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { changelogPath } from "../../tools/mobile-release/src/changelog.ts";
import { readReleaseCertificate } from "../../tools/mobile-release/src/release-certificate.ts";
import {
  parseVersion as parseMobileVersion,
  versionCodeOf,
} from "../../tools/mobile-release/src/version.ts";
import { appCommits, type Commit, readTags, versionsOfReleaseTag } from "./app-versions.ts";

const USAGE =
  "Usage: node --conditions=@nothomealone/source scripts/release/release-notes.ts --web-version <version> [--web-from <tag>] " +
  '--mobile-version <version> [--mobile-from <tag>] [--api-versions "v1, v2"] [--beta] ' +
  "--repository <owner/repo> --title-output <file> --output <file>";

const SUBJECT = /^(\w+)(?:\([^)]*\))?(!)?:\s*(\S.*)$/;

type Section = "breaking" | "features" | "fixes";

const HEADINGS: Record<Section, string> = {
  breaking: "Breaking changes",
  features: "Features",
  fixes: "Fixes",
};

function sectionOf(commit: Commit): { section: Section; text: string } | null {
  const [subject = "", ...body] = commit.message.split("\n");
  const match = SUBJECT.exec(subject.trim());
  if (match === null) return null;
  const [, type, bang, text = ""] = match;
  if (bang === "!" || body.some((line) => /^BREAKING[ -]CHANGE:/.test(line))) {
    return { section: "breaking", text };
  }
  if (type === "feat") return { section: "features", text };
  if (type === "fix" || type === "perf") return { section: "fixes", text };
  return null;
}

/** The commits' breaking changes, features and fixes, each linked to its commit. */
export function changesOf(commits: readonly Commit[], repository: string): string {
  const sections = (["breaking", "features", "fixes"] as const)
    .map((section) => {
      const lines = commits
        .map((commit) => ({ commit, entry: sectionOf(commit) }))
        .filter(({ entry }) => entry?.section === section)
        .map(
          ({ commit, entry }) =>
            `- ${entry?.text ?? ""} ([${commit.hash.slice(0, 7)}](https://github.com/${repository}/commit/${commit.hash}))`,
        );
      return lines.length === 0 ? null : [`### ${HEADINGS[section]}`, "", ...lines].join("\n");
    })
    .filter((section) => section !== null);
  return sections.length === 0 ? "Small improvements and fixes." : sections.join("\n\n");
}

export interface NotesOptions {
  readonly repository: string;
  readonly web: {
    readonly version: string;
    readonly from: string | null;
    readonly changes: string;
  };
  readonly mobile: {
    readonly version: string;
    readonly from: string | null;
    readonly changelog: string;
    readonly apiVersions: string;
    readonly certificate: string;
  };
  /** True when no release before this one carried both apps, so servers before it can't read its tag. */
  readonly firstTogether: boolean;
  /** True for a beta of main's HEAD. */
  readonly beta: boolean;
}

export function releaseTitle(webVersion: string, mobileVersion: string): string {
  return `NotHomeAlone ${webVersion} · app ${mobileVersion}`;
}

function unchanged(repository: string, from: string): string {
  return `Unchanged: the same signed files as [${from}](https://github.com/${repository}/releases/tag/${from}).`;
}

/** What a beta's notes open with (docs/installation/decisions/0026-beta-releases.md). */
function betaNotice(mobileBeta: boolean): string[] {
  const subject = mobileBeta
    ? "the server, the web app and the Android app"
    : "the server and web app";
  const app = mobileBeta
    ? "The Android app installed from GitHub offers its beta only with Include beta versions on in its " +
      "App updates screen."
    : "The Android app is its last release, unchanged.";
  return [
    `> **Beta** of ${subject}, built from \`main\`, a preview of the next release. It is ` +
      "never GitHub's latest release: a server offers it only with Settings › Updates › " +
      `Include beta versions on. ${app}`,
    "",
  ];
}

/** The release's notes in Markdown. */
export function releaseNotes(options: NotesOptions): string {
  const { repository, web, mobile } = options;
  const docs = `https://github.com/${repository}/blob/main/docs`;
  const apk = `nothomealone-${mobile.version}`;
  const lines = [
    ...(options.beta ? betaNotice(mobile.from === null) : []),
    `## Server and web app ${web.version}`,
    "",
    web.from === null ? web.changes : unchanged(repository, web.from),
    "",
    `## Android app ${mobile.version}`,
    "",
    ...(mobile.from === null
      ? [mobile.changelog.trim(), "", `Speaks API versions: ${mobile.apiVersions}`]
      : [unchanged(repository, mobile.from)]),
    "",
    "## Files",
    "",
    `- \`nothomealone-${web.version}-linux-*.tar.gz\`, \`install.sh\`, \`compose.yaml\` and \`image-digest.txt\`: the server, to install or update`,
    `- \`${apk}.apk\`: the signed Android app, to install directly`,
    `- \`${apk}.aab\`: the Android app's bundle, as uploaded to Google Play`,
    "- `SHA256SUMS` and `SHA256SUMS.sig`: every file's checksum, signed with the release key",
    "",
    `Android release certificate SHA-256: \`${mobile.certificate}\``,
    "",
    `How to check a release: ${docs}/installation/release-signing.md#checking-a-release-by-hand`,
  ];
  if (options.firstTogether) {
    lines.push(
      "",
      "## Updating a server from an earlier release",
      "",
      "This is the first release that carries both apps under one tag. Servers from earlier releases " +
        "can't read its tag, so Settings doesn't offer it as an update. Update such a server once " +
        "by hand, by running the install command again:",
      "",
      "```sh",
      `curl -fsSL https://github.com/${repository}/releases/latest/download/install.sh | sudo bash`,
      "```",
    );
  }
  return `${lines.join("\n")}\n`;
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        "web-version": { type: "string" },
        "web-from": { type: "string", default: "" },
        "mobile-version": { type: "string" },
        "mobile-from": { type: "string", default: "" },
        "api-versions": { type: "string", default: "" },
        beta: { type: "boolean", default: false },
        repository: { type: "string" },
        "title-output": { type: "string" },
        output: { type: "string" },
      },
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const webVersion = values["web-version"];
  const mobileVersion = values["mobile-version"];
  const { repository, output } = values;
  const titleOutput = values["title-output"];
  if (
    webVersion === undefined ||
    mobileVersion === undefined ||
    repository === undefined ||
    output === undefined ||
    titleOutput === undefined
  ) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const root = process.cwd();
  const tags = readTags(root);
  const webFrom = values["web-from"] === "" ? null : values["web-from"];
  const mobileFrom = values["mobile-from"] === "" ? null : values["mobile-from"];
  const notes = releaseNotes({
    repository,
    web: {
      version: webVersion,
      from: webFrom,
      changes: webFrom === null ? changesOf(appCommits(root, "web", tags), repository) : "",
    },
    mobile: {
      version: mobileVersion,
      from: mobileFrom,
      changelog:
        mobileFrom === null
          ? await readFile(
              join(root, changelogPath("en-US", versionCodeOf(parseMobileVersion(mobileVersion)))),
              "utf8",
            )
          : "",
      apiVersions: values["api-versions"],
      certificate: await readReleaseCertificate(root),
    },
    firstTogether: !tags.some((tag) => versionsOfReleaseTag(tag) !== null),
    beta: values.beta,
  });
  await writeFile(output, notes);
  await writeFile(titleOutput, releaseTitle(webVersion, mobileVersion));
  process.stdout.write(`Wrote ${output} and ${titleOutput}\n`);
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
