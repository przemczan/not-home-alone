import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const repository = new URL("../../", import.meta.url);

const workflow = await readFile(
  new URL("../../.github/workflows/release.yml", import.meta.url),
  "utf8",
);

const releaseConfig: unknown = JSON.parse(
  await readFile(new URL("../../.releaserc.json", import.meta.url), "utf8"),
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
  it("runs on pushes to main and rc, and by hand", () => {
    expect(workflow).toMatch(
      /^on:\n {2}push:\n {4}branches:\n {6}- main\n {6}- rc\n {2}workflow_dispatch:\n/m,
    );
    expect(workflow).not.toMatch(
      /^ {2}(pull_request|pull_request_target|release|schedule|workflow_run):/m,
    );
  });

  it("takes the version from semantic-release, and goes on only when it releases one", () => {
    const version = job("version");

    expect(version).toContain("fetch-depth: 0");
    expect(version).toContain("node scripts/release/semantic-release.ts --dry-run");
    expect(version).toMatch(
      /^ {6}version: \$\{\{ steps\.semantic-release\.outputs\.version \}\}$/m,
    );
    expect(version).toMatch(/^ {6}tag: \$\{\{ steps\.semantic-release\.outputs\.tag \}\}$/m);
    expect(job("build")).toMatch(/^ {4}if: needs\.version\.outputs\.version != ''$/m);
    for (const name of ["image", "sign", "publish"]) {
      expect(job(name), name).toMatch(/^ {4}if: needs\.version\.outputs\.tag != ''$/m);
    }
    expect(workflow).not.toContain("inputs.version");
  });

  it("releases from main only once stable releases are on", () => {
    expect(job("version")).toContain("vars.STABLE_RELEASES_ENABLED == 'true'");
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
    for (const line of uses) {
      expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40} # v\d/);
    }
  });

  it("builds, smoke-tests and pushes the image before signing", () => {
    const image = job("image");

    expect(image).toMatch(/^ {4}needs: \[version, build\]$/m);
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
    expect(job("sign")).toMatch(/^ {4}needs: \[version, image\]$/m);
  });

  it("fills the draft and tags the signed digest before making the release public", () => {
    const publish = job("publish");
    const upload = publish.indexOf('gh release upload "$TAG"');
    const tag = publish.indexOf("scripts/release/container.ts tag");
    const isPublic = publish.indexOf("--draft=false");

    expect(publish).toMatch(/^ {6}packages: write$/m);
    expect(upload).toBeGreaterThan(-1);
    expect(tag).toBeGreaterThan(upload);
    expect(isPublic).toBeGreaterThan(tag);
  });

  it("builds the tarballs for semantic-release's version and names the repository in them", () => {
    const build = job("build");

    expect(build).toContain(
      'run: pnpm release:build --version "$VERSION" --repository "$GITHUB_REPOSITORY"\n',
    );
    expect(build).toContain(
      'run: pnpm release:assemble --version "$VERSION" --repository "$GITHUB_REPOSITORY"\n',
    );
  });

  it("builds ffmpeg once, through the cache keyed as build.ts keys it, before the tests and the tarballs", () => {
    const build = job("build");
    const cacheStep = (action: "restore" | "save") =>
      build.search(
        new RegExp(
          `uses: actions/cache/${action}@[0-9a-f]{40} # v[\\d.]+\\n {8}with:\\n {10}path: \\.cache/release/ffmpeg\\n {10}key: release-ffmpeg-\\$\\{\\{ steps\\.ffmpeg-cache\\.outputs\\.key \\}\\}\\n`,
        ),
      );
    const key = build.indexOf(
      'run: echo "key=$(node scripts/release/ffmpeg/build.ts --cache-key)" >> "$GITHUB_OUTPUT"\n',
    );
    const restore = cacheStep("restore");
    const ffmpeg = build.indexOf(
      "run: node scripts/release/ffmpeg/build.ts --arch x64 --arch arm64\n",
    );
    const save = cacheStep("save");
    const tests = build.indexOf("run: pnpm test\n");
    const tarballs = build.indexOf("run: pnpm release:build");

    expect(key).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(key);
    expect(ffmpeg).toBeGreaterThan(restore);
    expect(save).toBeGreaterThan(ffmpeg);
    expect(tests).toBeGreaterThan(save);
    expect(tarballs).toBeGreaterThan(tests);
    expect(build).toMatch(/^ {8}if: steps\.ffmpeg-restore\.outputs\.cache-hit != 'true'$/m);
    expect(build).not.toMatch(/uses: actions\/cache@/);
  });

  it("runs the tests against the minimal x64 ffmpeg build, as FFMPEG_DIR names it", () => {
    expect(job("build")).toContain(
      "        env:\n" +
        "          FFMPEG_DIR: ${{ github.workspace }}/.cache/release/ffmpeg/x64-${{ steps.ffmpeg-cache.outputs.key }}/bin\n" +
        "        run: pnpm test\n",
    );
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

  it("reads contents only, but where it tags and fills the release", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(workflow.match(/contents: write/g)).toHaveLength(2);
    expect(job("version")).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
    expect(job("publish")).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
  });
});

describe("the semantic-release config", () => {
  it("releases from main, prereleases such as 1.0.0-rc.1 from rc, tagged v<version> as drafts", () => {
    expect(releaseConfig).toMatchObject({
      branches: ["main", { name: "rc", prerelease: true }],
      tagFormat: "v${version}",
    });
    expect(JSON.stringify(releaseConfig)).toContain('"draftRelease":true');
  });
});
