// Says what a Release run releases and whether it waits for approval
// (docs/installation/decisions/0026-beta-releases.md): a workflow_dispatch form can't show the latest
// release, so the run summary opens with it and the release being made. A beta, or the first release
// after one, waits in the release-approval environment before signing, so neither is made by mistake.
// Built-in modules only.
//
//   gh release list --json tagName,isDraft,isPrerelease,publishedAt \
//     | node scripts/release/release-gate.ts --tag <tag, empty for none> --beta <true|false>
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { jsonField } from "./json.ts";

const USAGE =
  "Usage: gh release list --json tagName,isDraft,isPrerelease,publishedAt | " +
  "node scripts/release/release-gate.ts --tag <tag> --beta <true|false>";

/** A GitHub release, as `gh release list --json tagName,isDraft,isPrerelease,publishedAt` gives it. */
export interface GitHubRelease {
  readonly tagName: string;
  readonly isDraft: boolean;
  readonly isPrerelease: boolean;
  /** ISO 8601; empty or missing for a draft. */
  readonly publishedAt: string;
}

/** What the run releases: its tag, null when nothing calls for a release. */
export interface ReleasingPlan {
  readonly tag: string | null;
  readonly beta: boolean;
}

/** The releases `gh release list --json` printed, checked field by field. */
export function parseReleases(text: string): GitHubRelease[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("gh release list must print a JSON array");
  return parsed.map((entry: unknown, index): GitHubRelease => {
    const path = `releases[${String(index)}]`;
    const tagName = jsonField(entry, "tagName", path);
    const isDraft = jsonField(entry, "isDraft", path);
    const isPrerelease = jsonField(entry, "isPrerelease", path);
    const publishedAt = jsonField(entry, "publishedAt", path) ?? "";
    if (
      typeof tagName !== "string" ||
      typeof isDraft !== "boolean" ||
      typeof isPrerelease !== "boolean" ||
      typeof publishedAt !== "string"
    ) {
      throw new Error(`${path} has a field of the wrong type`);
    }
    return { tagName, isDraft, isPrerelease, publishedAt };
  });
}

/** The newest published release, by when it was published; null when there is none. */
export function latestRelease(releases: readonly GitHubRelease[]): GitHubRelease | null {
  let latest: GitHubRelease | null = null;
  for (const release of releases) {
    if (release.isDraft || release.publishedAt === "") continue;
    if (latest === null || Date.parse(release.publishedAt) > Date.parse(latest.publishedAt)) {
      latest = release;
    }
  }
  return latest;
}

function kindOf(beta: boolean): string {
  return beta ? "beta" : "stable";
}

/** `latest: <tag> (beta|stable), releasing: <tag> (beta|stable)`, or `none` and `nothing`. */
export function summaryLine(latest: GitHubRelease | null, plan: ReleasingPlan): string {
  const latestPart =
    latest === null ? "latest: none" : `latest: ${latest.tagName} (${kindOf(latest.isPrerelease)})`;
  const releasingPart =
    plan.tag === null ? "releasing: nothing" : `releasing: ${plan.tag} (${kindOf(plan.beta)})`;
  return `${latestPart}, ${releasingPart}`;
}

/** A beta, or the first release after one, waits for approval before signing. */
export function needsApproval(latest: GitHubRelease | null, plan: ReleasingPlan): boolean {
  return plan.beta || latest?.isPrerelease === true;
}

function prependToSummary(file: string, text: string): void {
  let existing = "";
  try {
    existing = readFileSync(file, "utf8");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  writeFileSync(file, `${text}\n\n${existing}`);
}

function main(): number {
  let values;
  try {
    ({ values } = parseArgs({
      options: { tag: { type: "string", default: "" }, beta: { type: "string" } },
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  if (values.beta !== "true" && values.beta !== "false") {
    process.stderr.write(`Give --beta true or false.\n${USAGE}\n`);
    return 2;
  }
  const plan: ReleasingPlan = {
    tag: values.tag === "" ? null : values.tag,
    beta: values.beta === "true",
  };
  const latest = latestRelease(parseReleases(readFileSync(0, "utf8")));
  const gate = needsApproval(latest, plan);
  const line = summaryLine(latest, plan);
  const summary = gate
    ? `${line}\n\nNeeds approval in the release-approval environment before signing.`
    : line;
  process.stdout.write(`${summary}\n`);
  const output = process.env["GITHUB_OUTPUT"];
  if (output !== undefined && output !== "") {
    appendFileSync(
      output,
      `gate=${String(gate)}\nlatest=${latest?.tagName ?? ""}\nsummary=${line}\n`,
    );
  }
  const stepSummary = process.env["GITHUB_STEP_SUMMARY"];
  if (stepSummary !== undefined && stepSummary !== "") prependToSummary(stepSummary, summary);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
