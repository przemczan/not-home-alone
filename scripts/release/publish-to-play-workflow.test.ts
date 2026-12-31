import { describe, expect, it } from "vitest";
import { LISTING_FOLDER } from "../../tools/mobile-release/src/store-listing.ts";
import {
  actionLines,
  job,
  nodeScripts,
  packageImports,
  PINNED_ACTION,
  readWorkflow,
} from "./workflow-text.ts";

const workflow = await readWorkflow("publish-to-play.yml");
const publish = job(workflow, "publish");

/** The bash `[[ =~ ]]` patterns the Find the release step accepts a tag by. */
function tagPatterns(): RegExp[] {
  return [...publish.matchAll(/\[\[ "\$tag" =~ (\S+) \]\]/g)].map(
    ([, pattern = ""]) => new RegExp(pattern),
  );
}

const accepts = (tag: string): boolean => tagPatterns().some((pattern) => pattern.test(tag));

describe("the publish to Play workflow", () => {
  it("runs only by hand or from Release, with read-only contents and no environment", () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(workflow).toMatch(/^ {2}workflow_call:\n/m);
    expect(workflow).not.toMatch(
      /^ {2}(push|pull_request|pull_request_target|release|schedule|workflow_run):/m,
    );
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(workflow).not.toContain("contents: write");
    expect(workflow).not.toContain("environment:");
  });

  it("takes an optional release tag, and a track and a mode to choose from", () => {
    expect(workflow).toMatch(
      /^ {6}release:\n(?: {8}.+\n)*? {8}required: false\n {8}type: string$/m,
    );
    expect(workflow).toMatch(
      /^ {6}track:\n(?: {8}.+\n)*? {8}required: true\n {8}type: choice\n {8}options: \[internal, alpha, beta, production\]$/m,
    );
    expect(workflow).toMatch(
      /^ {6}mode:\n(?: {8}.+\n)*? {8}required: true\n {8}type: choice\n {8}options: \[live, draft\]$/m,
    );
  });

  it("falls back to the newest release, and accepts only a release's tag or an app's own tag", () => {
    expect(publish).toContain(
      'tag=${REQUESTED:-$(gh release view --repo "$GITHUB_REPOSITORY" --json tagName --jq .tagName)}',
    );
    expect(tagPatterns()).toHaveLength(3);
    expect(accepts("web-1.2.3_mobile-0.4.0")).toBe(true);
    expect(accepts("mobile-v0.4.0")).toBe(true);
    expect(accepts("v1.3.0-beta.1")).toBe(true);
    for (const tag of [
      "v1.2.3",
      "web-1.2.3",
      "mobile-v0.4",
      "mobile-v0.4.0-rc.1",
      "x-mobile-v0.4.0",
    ]) {
      expect(accepts(tag), tag).toBe(false);
    }
  });

  it("keeps a beta to the internal track, at the app version its bundle names, without the listing", () => {
    expect(publish).toContain('if [ "$TRACK" != internal ]; then');
    const bundle = /sed -nE 's\/(\S+)\/\\1\/p'/.exec(publish)?.[1] ?? "";
    expect(new RegExp(bundle).exec("nothomealone-0.11.0-beta.1.aab")?.[1]).toBe("0.11.0-beta.1");
    expect("nothomealone-0.10.0.aab").not.toMatch(new RegExp(bundle));
    expect(publish).toContain('app_tag="mobile-beta-v$version"');
    expect(publish).toContain('"$APP_TAG" != mobile-beta-v* ]]; then args+=(--listing); fi');
  });

  it("runs its own commit's scripts, with the app's tag beside them", () => {
    const [own = "", tag = "", ...others] = publish
      .split(/^ {6}- /m)
      .filter((step) => step.startsWith("uses: actions/checkout@"));

    expect(others).toEqual([]);
    expect(own).not.toMatch(/^ {10}(ref|path|repository):/m);
    expect(tag).toMatch(/^ {10}ref: refs\/tags\/\$\{\{ steps\.release\.outputs\.app_tag \}\}$/m);
    expect(tag).toMatch(/^ {10}path: app-tag$/m);
    for (const checkout of [own, tag]) expect(checkout).toContain("persist-credentials: false");
    expect(publish).not.toMatch(/node app-tag\/|working-directory:|\bcd /);
  });

  it("publishes the verified bundle of that release, with the keys, changelogs and listing of the app's own tag", () => {
    const verified = publish.indexOf(
      "run: node scripts/release/verify.ts dist/release --keys app-tag/deploy/keys/release-signing\n",
    );

    expect(publish).toContain(
      'gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --dir dist/release',
    );
    expect(verified).toBeGreaterThan(publish.indexOf("gh release download"));
    expect(publish.indexOf("node tools/mobile-release/src/publish-play.ts")).toBeGreaterThan(
      verified,
    );
    expect(publish).toContain(
      '--aab "dist/release/nothomealone-$VERSION.aab" --track "$TRACK" --mode "$MODE"',
    );
    expect(publish).toContain(`--listing-folder app-tag/${LISTING_FOLDER})`);
    expect(publish).toContain("TRACK: ${{ inputs.track }}");
    expect(publish).toContain("MODE: ${{ inputs.mode }}");
  });

  it("names the Play key in the publishing step's env alone", () => {
    const lines = workflow
      .split("\n")
      .filter((line) => line.includes("secrets."))
      .map((line) => line.trim());

    expect(lines).toEqual(["PLAY_SERVICE_ACCOUNT_JSON: ${{ secrets.PLAY_SERVICE_ACCOUNT_JSON }}"]);
    expect(publish.indexOf("secrets.PLAY_SERVICE_ACCOUNT_JSON")).toBeGreaterThan(
      publish.indexOf("name: Publish\n"),
    );
  });

  it("never builds, and runs scripts that import Node's modules only", async () => {
    expect(publish).not.toMatch(/gradle|pnpm/);
    const scripts = nodeScripts(publish);
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(await packageImports(script), script).toEqual([]);
  });

  it("pins every action to a commit", () => {
    const uses = actionLines(workflow);

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(PINNED_ACTION);
  });
});
