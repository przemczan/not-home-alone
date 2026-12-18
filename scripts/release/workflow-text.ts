// Reads GitHub workflows as text, for the tests that pin how the release workflows are built.
import { readFile } from "node:fs/promises";

const repository = new URL("../../", import.meta.url);

/** A workflow under .github/workflows/, as text. */
export function readWorkflow(file: string): Promise<string> {
  return readFile(new URL(`.github/workflows/${file}`, repository), "utf8");
}

/** One job's text, from its key to the next job's. */
export function job(workflow: string, name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start === -1) throw new Error(`The workflow has no job ${name}`);
  const next = workflow.slice(start + 1).search(/\n {2}[\w-]+:\n/);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
}

/** Every `uses:` line of a workflow. */
export function actionLines(workflow: string): string[] {
  return workflow.split("\n").filter((line) => /^\s*-?\s*uses:/.test(line));
}

/** An action pinned to a commit, its version in a comment. */
export const PINNED_ACTION = /uses: [\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40} # v\d/;

/** The modules a script imports that aren't Node's own, following its relative imports. */
export async function packageImports(script: string, seen = new Set<string>()): Promise<string[]> {
  const url = new URL(script, repository);
  if (seen.has(url.href)) return [];
  seen.add(url.href);
  const text = await readFile(url, "utf8");
  const found: string[] = [];
  // Type-only imports are erased, so they need nothing installed.
  const statements =
    /^\s*(?:import|export)\s(?!type\s)[^;]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;
  for (const [, from, bare] of text.matchAll(statements)) {
    const specifier = from ?? bare ?? "";
    if (specifier.startsWith("node:")) continue;
    if (specifier.startsWith(".")) {
      found.push(...(await packageImports(new URL(specifier, url).href, seen)));
    } else {
      found.push(specifier);
    }
  }
  return found;
}

/** The repository's scripts a job runs with `node`, by their paths from its root. */
export function nodeScripts(jobText: string): string[] {
  return [...jobText.matchAll(/node ((?:apps|scripts|tools)\/[\w./-]+\.ts)/g)].map(
    ([, script = ""]) => script,
  );
}
