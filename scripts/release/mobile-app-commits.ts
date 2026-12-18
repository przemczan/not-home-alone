/**
 * The semantic-release plugin of the app's releases (mobile-release-config.ts): commit-analyzer's
 * analysis of only the commits that touched the app's paths, so a server-only commit never calls
 * for an app release. The paths are changelog.ts's, which drafts the store changelogs from the
 * same commits.
 */
import { execFileSync } from "node:child_process";
import { analyzeCommits as analyzeConventionalCommits } from "@semantic-release/commit-analyzer";
import type { AnalyzeCommitsContext, ReleaseType } from "semantic-release";
import { APP_PATHS } from "../../tools/mobile-release/src/changelog.ts";

/** semantic-release hands every plugin the folder it runs in, which its types leave out. */
type Context = AnalyzeCommitsContext & { readonly cwd: string };

/** The commits since `since` (every commit when it is undefined) that touched the app's paths. */
export function appCommitHashes(cwd: string, since: string | undefined): Set<string> {
  const range = since === undefined || since === "" ? "HEAD" : `${since}..HEAD`;
  const log = execFileSync("git", ["log", "--format=%H", range, "--", ...APP_PATHS], {
    cwd,
    encoding: "utf8",
  });
  return new Set(log.split("\n").filter((hash) => hash !== ""));
}

export async function analyzeCommits(
  pluginConfig: Record<string, unknown>,
  context: Context,
): Promise<ReleaseType | null> {
  const appCommits = appCommitHashes(context.cwd, context.lastRelease.gitHead);
  const commits = context.commits.filter((commit) => appCommits.has(commit.hash));
  context.logger.log(
    `${commits.length} of ${context.commits.length} commits since the last app release touched the app`,
  );
  return analyzeConventionalCommits(pluginConfig, { ...context, commits });
}
