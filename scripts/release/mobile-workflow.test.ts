import { describe, expect, it } from "vitest";
import {
  actionLines,
  job as jobOf,
  nodeScripts,
  packageImports,
  PINNED_ACTION,
  readWorkflow,
} from "./workflow-text.ts";

const release = await readWorkflow("mobile-release.yml");
const prepare = await readWorkflow("mobile-prepare-release.yml");
const promote = await readWorkflow("mobile-publish-play.yml");

const job = (name: string): string => jobOf(release, name);

/** The trimmed lines of a workflow that name a secret. */
function secretLines(workflow: string, secret: string): string[] {
  return workflow
    .split("\n")
    .filter((line) => line.includes(`secrets.${secret}`))
    .map((line) => line.trim());
}

describe("the mobile release workflow", () => {
  it("runs only by hand, with a dry run that is on by default and no version to type", () => {
    expect(release).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}dry_run:\n/m);
    expect(release).not.toMatch(/^ {6}version:$/m);
    expect(release).toMatch(/^ {6}dry_run:\n(?: {8}.+\n)*? {8}default: true$/m);
    expect(release).not.toMatch(/^ {2}(push|pull_request|pull_request_target|schedule):/m);
  });

  it("checks main's HEAD for semantic-release's version, its literals and a free tag first", () => {
    const check = job("check");
    const version = check.indexOf("run: node scripts/release/mobile-version.ts check");

    expect(check).toMatch(/^ {10}ref: main$/m);
    expect(check).toContain("fetch-depth: 0");
    expect(version).toBeGreaterThan(check.indexOf("pnpm install"));
    expect(check).toContain("VERSION: ${{ steps.version.outputs.version }}");
    expect(
      check.indexOf('run: node tools/mobile-release/src/release-check.ts --version "$VERSION"'),
    ).toBeGreaterThan(version);
    expect(check.indexOf("release-check.ts")).toBeLessThan(check.indexOf("check-api-versions.ts"));
    for (const name of ["build", "rebuild"]) {
      expect(job(name), name).toMatch(/^ {4}needs: check$/m);
      expect(job(name), name).toMatch(/^ {10}ref: \$\{\{ needs\.check\.outputs\.commit \}\}$/m);
    }
  });

  it("refuses a real release started outside main", () => {
    expect(job("check")).toContain("if: ${{ !inputs.dry_run && github.ref != 'refs/heads/main' }}");
  });

  it("runs mobile:check, the tools' tests and the API-version check", () => {
    const check = job("check");

    expect(check).toContain("run: pnpm mobile:check\n");
    expect(check).toContain(
      "run: pnpm exec vitest run --project mobile-release --project scripts tools/mobile-release scripts/release/mobile-\n",
    );
    expect(check).toContain("tools/mobile-release/src/check-api-versions.ts");
    expect(check).toContain("--api-versions");
  });

  it("builds the Play bundle and the F-Droid APK unsigned, and scans the APK as F-Droid does", () => {
    const build = job("build");

    expect(build).toContain(":androidApp:bundlePlayRelease :androidApp:assembleFdroidRelease");
    expect(build).toContain("SOURCE_DATE_EPOCH=$(git log -1 --format=%ct)");
    expect(build).toContain(
      'fdroid scanner --exit-code "dist/mobile/unsigned/nothomealone-$VERSION.apk"',
    );
    expect(build).not.toContain("secrets.");
  });

  it("builds the F-Droid APK again without a cache and stops unless both are identical", () => {
    const rebuild = job("rebuild");
    const compare = job("compare");

    expect(rebuild).toContain("cache-disabled: true");
    expect(rebuild).toContain(":androidApp:assembleFdroidRelease");
    expect(compare).toMatch(/^ {4}needs: \[check, build, rebuild\]$/m);
    expect(compare).toMatch(
      /if cmp "dist\/mobile\/unsigned\/\$apk" "dist\/mobile\/rebuilt\/\$apk"/,
    );
    expect(compare).toContain("diffoscope");
    expect(compare).toContain("exit 1");
    expect(job("sign")).toMatch(/^ {4}needs: \[check, build, compare\]$/m);
  });

  it("signs only in release-signing, never on a dry run, and publishes only what it signed", () => {
    const sign = job("sign");

    expect(release.match(/environment: /g)).toHaveLength(1);
    expect(sign).toMatch(/^ {4}environment: release-signing$/m);
    for (const name of ["sign", "publish", "play"]) {
      expect(job(name), name).toMatch(/^ {4}if: \$\{\{ !inputs\.dry_run \}\}$/m);
    }
    expect(job("publish")).toMatch(/^ {4}needs: \[check, sign\]$/m);
    expect(job("play")).toMatch(/^ {4}needs: \[check, sign, publish\]$/m);
  });

  it("refuses to sign without all four keystore secrets, and checks the pinned certificate", () => {
    const sign = job("sign");

    expect(sign).toContain(
      "for name in MOBILE_KEYSTORE_BASE64 MOBILE_STORE_PASSWORD MOBILE_KEY_ALIAS MOBILE_KEY_PASSWORD; do",
    );
    expect(sign).toContain("trap 'rm -f \"$keystore\"' EXIT");
    expect(sign).toContain('keystore="$RUNNER_TEMP/');
    expect(sign).toContain("node tools/mobile-release/src/check-certificate.ts");
    expect(sign).toContain("apksigcopier compare");
  });

  it("keeps every secret in the env of the one step that needs it", () => {
    const sign = job("sign");

    for (const secret of [
      "MOBILE_KEYSTORE_BASE64",
      "MOBILE_STORE_PASSWORD",
      "MOBILE_KEY_ALIAS",
      "MOBILE_KEY_PASSWORD",
      "RELEASE_SIGNING_KEY",
    ]) {
      const lines = secretLines(release, `${secret} `);
      expect(lines, secret).toEqual([`${secret}: \${{ secrets.${secret} }}`]);
      expect(sign, secret).toContain(lines[0]);
    }
    expect(secretLines(release, "PLAY_SERVICE_ACCOUNT_JSON")).toEqual([
      "PLAY_SERVICE_ACCOUNT_JSON: ${{ secrets.PLAY_SERVICE_ACCOUNT_JSON }}",
    ]);
    expect(job("play")).toContain("secrets.PLAY_SERVICE_ACCOUNT_JSON");
  });

  it("signs SHA256SUMS with the server releases' ed25519 scheme and verifies it", () => {
    const sign = job("sign");
    const sums = sign.indexOf("node scripts/release/write-sums.ts --folder dist/mobile/release");
    const signed = sign.indexOf("node scripts/release/sign.ts --folder dist/mobile/release");
    const verified = sign.indexOf("node scripts/release/verify.ts dist/mobile/release");

    expect(sums).toBeGreaterThan(sign.indexOf("apksigner sign"));
    expect(signed).toBeGreaterThan(sums);
    expect(verified).toBeGreaterThan(signed);
  });

  it("tags the checked commit through the release, never pushing, and never takes the latest release", () => {
    const publish = job("publish");

    expect(publish).toContain('gh release create "$TAG" dist/mobile/release/*');
    expect(publish).toContain('--target "$COMMIT"');
    expect(publish).toContain("--notes-file dist/mobile/notes.md --latest=false");
    expect(release).not.toMatch(/git push|git tag/);
  });

  it("puts the bundle on Play's internal track", () => {
    expect(job("play")).toContain("--track internal --mode live --listing");
  });

  it("reads contents only, but where semantic-release checks it could push and where it publishes", () => {
    expect(release).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(release.match(/contents: write/g)).toHaveLength(2);
    expect(job("check")).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
    expect(job("publish")).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
  });

  it("pins every action to a commit", () => {
    const uses = actionLines(release);

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(PINNED_ACTION);
  });

  it("signs and publishes with scripts that import Node's modules only", async () => {
    const scripts = ["sign", "publish", "play"].flatMap((name) => nodeScripts(job(name)));

    for (const name of ["sign", "publish", "play"]) expect(job(name), name).not.toContain("pnpm");
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(await packageImports(script), script).toEqual([]);
  });
});

describe("the mobile publish to Play workflow", () => {
  const publish = jobOf(promote, "publish");

  it("runs only by hand, with read-only contents", () => {
    expect(promote).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(promote).not.toMatch(/^ {2}(push|pull_request|pull_request_target|schedule):/m);
    expect(promote).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(promote).not.toContain("contents: write");
  });

  it("offers every track, and publishes the bundle of a mobile-v release after verifying its sums", () => {
    expect(promote).toContain("options: [internal, alpha, beta, production]");
    expect(publish).toContain("^mobile-v[0-9]+\\.[0-9]+\\.[0-9]+$");
    expect(publish).toContain("ref: refs/tags/${{ steps.release.outputs.tag }}");
    const verified = publish.indexOf("node scripts/release/verify.ts dist/mobile/release");
    expect(verified).toBeGreaterThan(-1);
    expect(publish.indexOf("tools/mobile-release/src/publish-play.ts")).toBeGreaterThan(verified);
  });

  it("never builds, and runs scripts that import Node's modules only", async () => {
    expect(publish).not.toMatch(/gradle|pnpm/);
    const scripts = nodeScripts(publish);
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(await packageImports(script), script).toEqual([]);
  });

  it("pins every action to a commit", () => {
    for (const line of actionLines(promote)) expect(line).toMatch(PINNED_ACTION);
  });
});

describe("the prepare mobile release workflow", () => {
  const bump = jobOf(prepare, "bump");

  it("runs only by hand, from main", () => {
    expect(prepare).toMatch(/^on:\n {2}workflow_dispatch:\n\n/m);
    expect(prepare).not.toMatch(/^ {2}(push|pull_request|pull_request_target|schedule):/m);
    expect(bump).toContain("if: ${{ github.ref != 'refs/heads/main' }}");
    expect(bump).toMatch(/^ {10}ref: main$/m);
    expect(bump).toContain("fetch-depth: 0");
  });

  it("bumps to the version semantic-release works out, and only when there is one", () => {
    const version = bump.indexOf("run: node scripts/release/mobile-version.ts next");

    expect(version).toBeGreaterThan(bump.indexOf("pnpm install --frozen-lockfile"));
    expect(bump.indexOf('run: pnpm mobile:bump "$VERSION"')).toBeGreaterThan(version);
    expect(bump.match(/if: steps\.version\.outputs\.version != ''/g)).toHaveLength(2);
  });

  it("opens a pull request from its own branch as a chore, never pushing to main", () => {
    expect(bump).toContain('branch="mobile-release/$VERSION"');
    expect(bump).toContain('title="chore(mobile): release $VERSION"');
    expect(bump).toContain('git push origin "$branch"');
    expect(bump).toContain('gh pr create --repo "$GITHUB_REPOSITORY" --base main --head "$branch"');
    expect(prepare).not.toMatch(/git push(?! origin "\$branch")|git tag/);
  });

  it("opens it with MOBILE_RELEASE_PR_TOKEN when set, and says when the checks need starting", () => {
    expect(secretLines(prepare, "MOBILE_RELEASE_PR_TOKEN")).toEqual([
      "GH_TOKEN: ${{ secrets.MOBILE_RELEASE_PR_TOKEN || github.token }}",
      "HAS_PR_TOKEN: ${{ secrets.MOBILE_RELEASE_PR_TOKEN != '' }}",
    ]);
    expect(bump).toContain("::notice::MOBILE_RELEASE_PR_TOKEN isn't set");
  });

  it("writes contents and pull requests in its one job only", () => {
    expect(prepare).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(bump).toMatch(/^ {4}permissions:\n {6}contents: write\n {6}pull-requests: write\n/m);
  });

  it("pins every action to a commit", () => {
    const uses = actionLines(prepare);

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(PINNED_ACTION);
  });
});
