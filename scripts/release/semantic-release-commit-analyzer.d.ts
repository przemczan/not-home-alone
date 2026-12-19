// @semantic-release/commit-analyzer ships no types; app-versions.ts calls its one step without
// semantic-release, with only the parts of semantic-release's context it reads.
declare module "@semantic-release/commit-analyzer" {
  export function analyzeCommits(
    pluginConfig: Record<string, unknown>,
    context: {
      readonly commits: readonly { readonly hash: string; readonly message: string }[];
      readonly cwd: string;
      readonly logger: { readonly log: (...messages: unknown[]) => void };
    },
  ): Promise<string | null>;
}
