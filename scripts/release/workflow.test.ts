import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const repository = new URL("../../", import.meta.url);

const workflow = await readFile(
  new URL("../../.github/workflows/release.yml", import.meta.url),
  "utf8",
);

/** One job's text, from its key to the next job's. */
function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start === -1) throw new Error(`The workflow has no job ${name}`);
  const next = workflow.slice(start + 1).search(/\n {2}[\w-]+:\n/);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
}

/** The modules a script imports that aren't Node's own, following its relative imports. */
async function packageImports(script: string, seen = new Set<string>()): Promise<string[]> {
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

describe("the release workflow", () => {
  it("is started by hand only", () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(workflow).not.toMatch(/^ {2}(push|pull_request|release|schedule|workflow_run):/m);
  });

  it("signs in the release-signing environment, with the key in that step's env alone", () => {
    expect(workflow).toContain("environment: release-signing");
    const keyLines = workflow
      .split("\n")
      .filter((line) => line.includes("secrets.RELEASE_SIGNING_KEY"));
    expect(keyLines.map((line) => line.trim())).toEqual([
      "RELEASE_SIGNING_KEY: ${{ secrets.RELEASE_SIGNING_KEY }}",
      "RELEASE_SIGNING_KEY_PREVIOUS: ${{ secrets.RELEASE_SIGNING_KEY_PREVIOUS }}",
    ]);
  });

  it("pins every action to a commit", () => {
    const uses = workflow.split("\n").filter((line) => /^\s*-?\s*uses:/.test(line));

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d/);
  });

  it("builds, smoke-tests and pushes the image before signing", () => {
    const image = job("image");

    expect(image).toMatch(/^ {4}needs: build$/m);
    expect(image).toMatch(
      /^ {4}permissions:\n {6}contents: read\n {6}packages: write\n {6}id-token: write\n {6}attestations: write\n/m,
    );
    const smoke = image.indexOf("scripts/release/container-smoke.ts");
    const push = image.indexOf("--push");
    expect(smoke).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(smoke);
    expect(image).toContain("--password-stdin");
    expect(image).toContain("actions/attest-build-provenance@");
    expect(image).toContain("push-to-registry: true");
    expect(image.indexOf("container.ts finish")).toBeGreaterThan(push);
    expect(image).toContain("overwrite: true");
    expect(job("sign")).toMatch(/^ {4}needs: image$/m);
  });

  it("tags the signed digest before making the release public", () => {
    const publish = job("publish");
    const draft = publish.indexOf("--draft \\\n");
    const tag = publish.indexOf("scripts/release/container.ts tag");
    const isPublic = publish.indexOf("--draft=false");

    expect(publish).toMatch(/^ {6}packages: write$/m);
    expect(draft).toBeGreaterThan(-1);
    expect(tag).toBeGreaterThan(draft);
    expect(isPublic).toBeGreaterThan(tag);
  });

  it("names the repository in the tarballs it builds", () => {
    expect(job("build")).toContain('run: pnpm release:build --repository "$GITHUB_REPOSITORY"\n');
  });

  it("signs and verifies without pnpm install, with scripts that import Node's modules only", async () => {
    for (const name of ["sign", "publish"]) {
      const text = job(name);
      expect(text).not.toContain("pnpm");
      const scripts = [...text.matchAll(/node (scripts\/release\/[\w-]+\.ts)/g)].map(
        ([, script = ""]) => script,
      );
      expect(scripts.length).toBeGreaterThan(0);
      for (const script of scripts) expect(await packageImports(script), script).toEqual([]);
    }
  });

  it("reads contents only, but where it publishes", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(workflow.match(/contents: write/g)).toHaveLength(1);
  });
});
