// @semantic-release/commit-analyzer ships no types; mobile-app-commits.ts calls its one step.
declare module "@semantic-release/commit-analyzer" {
  import type { AnalyzeCommitsContext, ReleaseType } from "semantic-release";

  export function analyzeCommits(
    pluginConfig: Record<string, unknown>,
    context: AnalyzeCommitsContext,
  ): Promise<ReleaseType | null>;
}
