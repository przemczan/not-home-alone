import {
  problemMediaType,
  problemTypes,
  type GitUpdates,
  type UpdateRun,
  type Updates,
  type UpdatesOverview,
  updateSettingsSchema,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const url = "/api/v1/updates";
const settingsUrl = "/api/v1/updates/settings";
const checkUrl = "/api/v1/updates/check";
const runUrl = "/api/v1/updates/run";
const installUrl = "/api/v1/updates/install";
const branchUrl = "/api/v1/updates/branch";
const releaseUrl = "https://github.com/family-apps/nothomealone/releases/tag/v1.4.0";

const overview: UpdatesOverview = {
  installMethod: "script",
  running: { version: "1.3.0", architecture: "x64", commit: null, branch: null },
  repository: "family-apps/nothomealone",
  source: "release",
  git: null,
  check: {
    enabled: true,
    lastCheckedAt: "2026-12-12T09:00:00.000Z",
    lastFailedAt: null,
    failure: null,
  },
  latest: {
    version: "1.4.0",
    url: releaseUrl,
    notes: "<b>Shopping</b> lists\n- Faster sync",
    publishedAt: "2026-12-11T12:00:00.000Z",
  },
  newer: true,
  older: false,
  sameTrack: true,
  availability: "available",
  run: null,
};

/** A git-mode test instance on `git.branch`, its latest commit the one running. */
function gitOverview(git: Partial<GitUpdates>): UpdatesOverview {
  return {
    ...overview,
    running: {
      ...overview.running,
      branch: "main",
      commit: "0123456789abcdef0123456789abcdef01234567",
    },
    source: "git",
    git: {
      repository: "https://github.com/family-apps/nothomealone.git",
      branch: "main",
      branches: ["feature/meals", "feature/week", "main"],
      allowedBranches: "feature/*",
      returnedToMain: null,
      latestCommit: "0123456789abcdef0123456789abcdef01234567",
      latestVersion: "1.3.0-dev+0123456",
      checkedAt: "2026-12-12T09:00:00.000Z",
      failure: null,
      buildWarning: null,
      ...git,
    },
    latest: null,
    newer: false,
  };
}

function runAt(
  step: UpdateRun["step"],
  state: UpdateRun["state"] = "running",
  reason: UpdateRun["reason"] = null,
): UpdateRun {
  return {
    requestId: "5d0c7a52-1f43-4c55-9a0e-2b6f0c1d9e11",
    fromVersion: "1.3.0",
    toVersion: "1.4.0",
    state,
    step,
    reason,
    startedAt: "2026-12-13T10:00:00.000Z",
    finishedAt: state === "running" ? null : "2026-12-13T10:03:00.000Z",
  };
}

function updatesWith(run: UpdateRun): Updates {
  return { availability: "available", run };
}

function accepted(body: Updates): Response {
  return new Response(JSON.stringify(body), {
    status: 202,
    headers: { "content-type": "application/json" },
  });
}

function stubUpdates(updates: UpdatesOverview, routes: Parameters<typeof stubApi>[0] = {}) {
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [] }),
    [`GET ${url}`]: () => updates,
    [`GET ${settingsUrl}`]: () => ({ includeBetas: false }),
    ...routes,
  });
}

/** The command a CopyField holds. */
function commandIn(field: HTMLElement): string | undefined {
  return field.querySelector("code")?.textContent ?? undefined;
}

/** Answers each poll of the run in turn, the last one from then on; a function answers its own. */
function runAnswers(...answers: readonly (Updates | (() => unknown))[]) {
  let next = 0;
  return () => {
    const answer = answers[Math.min(next, answers.length - 1)];
    next += 1;
    return typeof answer === "function" ? answer() : answer;
  };
}

/** Lets the page poll once more. */
async function nextPoll() {
  await vi.advanceTimersByTimeAsync(2000);
}

describe("Settings › Updates", () => {
  it("lets an admin reach it through the Settings tabs and shows the releases", async () => {
    stubUpdates(overview);
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    const tabs = within(sections)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(tabs.indexOf("Updates")).toBe(tabs.indexOf("Backups") + 1);
    await user.click(within(sections).getByRole("link", { name: "Updates" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/updates");
    await screen.findByText("1.3.0");
    const release = screen.getByRole("region", { name: "Release" });
    expect(within(release).getByText("1.3.0")).toBeVisible();
    expect(within(release).getByText("1.4.0")).toBeVisible();
    expect(within(release).getByRole("link", { name: "Release notes on GitHub" })).toHaveAttribute(
      "href",
      releaseUrl,
    );
    // The notes are plain text: their markup is shown, never rendered.
    expect(within(release).getByText(/<b>Shopping<\/b> lists/)).toBeInTheDocument();
    expect(release.querySelector("b")).toBeNull();
    expect(within(release).getByText("None yet")).toBeVisible();
    expect(within(release).getByRole("button", { name: "Check now" })).toBeEnabled();
    const update = screen.getByRole("region", { name: "Update" });
    expect(within(update).getByRole("button", { name: "Install update" })).toBeEnabled();
  });

  it("says Never before the first check, and why the last one failed", async () => {
    stubUpdates({
      ...overview,
      check: {
        enabled: true,
        lastCheckedAt: null,
        lastFailedAt: "2026-12-13T09:00:00.000Z",
        failure: "network",
      },
      latest: null,
      newer: false,
    });
    renderApp("/settings/updates");

    expect(await screen.findByText("Never")).toBeVisible();
    expect(screen.getByText("Last check failed")).toBeVisible();
    expect(screen.getByText("GitHub couldn't be reached.")).toBeVisible();
    expect(screen.getByText("None found yet")).toBeVisible();
  });

  it("shows the latest release a Check now finds", async () => {
    const calls = stubUpdates(
      { ...overview, latest: null, newer: false },
      { [`POST ${checkUrl}`]: () => overview },
    );
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Check now" }));

    expect(await screen.findByText("1.4.0")).toBeVisible();
    expect(screen.getByRole("button", { name: "Install update" })).toBeVisible();
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("says when to try again once Check now is rate-limited", async () => {
    stubUpdates(overview, {
      [`POST ${checkUrl}`]: () =>
        new Response(
          JSON.stringify({ type: problemTypes.rateLimited, title: "Problem", status: 429 }),
          { status: 429, headers: { "content-type": problemMediaType, "retry-after": "120" } },
        ),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Check now" }));

    expect(
      await screen.findByText(/at most once a minute and 10 times an hour\. Try again after .+\./),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Check now" })).toBeEnabled();
  });

  it("has the beta switch off, and turning it on saves it and loads the overview again", async () => {
    let includeBetas = false;
    const calls = stubUpdates(overview, {
      [`GET ${settingsUrl}`]: () => ({ includeBetas }),
      [`PUT ${settingsUrl}`]: (call) => {
        ({ includeBetas } = updateSettingsSchema.parse(call.body));
        return { includeBetas };
      },
    });
    const { user } = renderApp("/settings/updates");

    const toggle = await screen.findByRole("switch", { name: "Include beta versions" });
    await vi.waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/Betas are test versions/)).toBeVisible();
    const overviewLoads = () =>
      calls.filter((call) => call.method === "GET" && call.path === url).length;
    const before = overviewLoads();

    await user.click(toggle);

    await vi.waitFor(() => {
      expect(overviewLoads()).toBe(before + 1);
    });
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      { includeBetas: true },
    ]);
    expect(screen.getByRole("switch", { name: "Include beta versions" })).toBeChecked();
  });

  it("marks a beta as the latest release", async () => {
    stubUpdates({ ...overview, latest: { ...overview.latest!, version: "1.4.0-beta.1" } });
    renderApp("/settings/updates");

    expect(await screen.findByText("1.4.0-beta.1")).toBeVisible();
    const release = screen.getByRole("region", { name: "Release" });
    expect(within(release).getAllByText("Beta")).toHaveLength(1);
  });

  it("has no beta switch while release checks are off", async () => {
    stubUpdates({
      ...overview,
      check: { enabled: false, lastCheckedAt: null, lastFailedAt: null, failure: null },
      latest: null,
      newer: false,
      availability: "checks-off",
    });
    renderApp("/settings/updates");

    await screen.findByText(/UPDATE_CHECK=false/);
    expect(screen.queryByRole("switch", { name: "Include beta versions" })).toBeNull();
  });

  it("has no Check now while release checks are off", async () => {
    stubUpdates({
      ...overview,
      check: { enabled: false, lastCheckedAt: null, lastFailedAt: null, failure: null },
      latest: null,
      newer: false,
      availability: "checks-off",
    });
    renderApp("/settings/updates");

    expect(await screen.findByText(/UPDATE_CHECK=false/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Check now" })).toBeNull();
    expect(
      screen.getByText("Updates can't be installed from Settings while release checks are off."),
    ).toBeVisible();
  });

  it("says the server is on the latest release", async () => {
    stubUpdates({ ...overview, running: { ...overview.running, version: "1.4.0" }, newer: false });
    renderApp("/settings/updates");

    expect(await screen.findByText("You're on the latest release.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("says why a beta newer than the latest release isn't taken back to it", async () => {
    stubUpdates({
      ...overview,
      running: { ...overview.running, version: "1.5.0-beta.1" },
      newer: false,
      older: true,
    });
    renderApp("/settings/updates");

    expect(
      await screen.findByText(
        /^This server runs the beta 1\.5\.0-beta\.1, newer than the latest release 1\.4\.0\. Settings never goes back to an older release/,
      ),
    ).toBeVisible();
    expect(screen.queryByText("You're on the latest release.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("shows a development build's commit and branch, and no release offer", async () => {
    const commit = "0123456789abcdef0123456789abcdef01234567";
    stubUpdates({
      ...overview,
      running: {
        version: "1.4.1-dev+0123456",
        architecture: "x64",
        commit,
        branch: "feature/week",
      },
      newer: false,
    });
    renderApp("/settings/updates");

    const link = await screen.findByRole("link", { name: "0123456" });
    expect(link).toHaveAttribute(
      "href",
      `https://github.com/family-apps/nothomealone/commit/${commit}`,
    );
    expect(link).toHaveAttribute("title", commit);
    expect(screen.getByText("feature/week")).toBeVisible();
    expect(screen.getByText("Development build")).toBeVisible();
    expect(screen.queryByText("Beta")).toBeNull();
    expect(
      screen.getByText("This is a development build from a branch. Releases aren't offered to it."),
    ).toBeVisible();
    expect(screen.queryByText("You're on the latest release.")).toBeNull();
  });

  it("shows git mode's branch, its new commit and the build's warning, with Update", async () => {
    const latestCommit = "89abcdef0123456789abcdef0123456789abcdef";
    stubUpdates({
      ...overview,
      running: {
        version: "1.4.1-dev+0123456",
        architecture: "x64",
        commit: "0123456789abcdef0123456789abcdef01234567",
        branch: "main",
      },
      source: "git",
      git: {
        // A fork, which both commits link to rather than the releases' repository.
        repository: "git@github.com:anna/nothomealone.git",
        branch: "feature/week",
        branches: ["feature/week", "main"],
        allowedBranches: "*",
        returnedToMain: null,
        latestCommit,
        latestVersion: "1.4.1-dev+89abcde",
        checkedAt: "2026-12-12T09:00:00.000Z",
        failure: null,
        buildWarning: "the ffmpeg recipe differs",
      },
      latest: null,
    });
    renderApp("/settings/updates");

    expect((await screen.findByText("feature/week")).tagName).toBe("STRONG");
    const release = screen.getByRole("region", { name: "Release" });
    expect(within(release).getByRole("link", { name: "89abcde" })).toHaveAttribute(
      "href",
      `https://github.com/anna/nothomealone/commit/${latestCommit}`,
    );
    expect(within(release).getByRole("link", { name: "0123456" })).toHaveAttribute(
      "href",
      "https://github.com/anna/nothomealone/commit/0123456789abcdef0123456789abcdef01234567",
    );
    expect(
      within(release).getByText("The last build warned: the ffmpeg recipe differs"),
    ).toBeVisible();
    expect(within(release).queryByRole("switch")).toBeNull();
    const update = screen.getByRole("region", { name: "Update" });
    expect(
      within(update).getByText(/^A new commit is available: 1\.4\.1-dev\+89abcde\./),
    ).toBeVisible();
    expect(within(update).getByRole("button", { name: "Update" })).toBeEnabled();
    expect(screen.queryByText(/Releases aren't offered to it/)).toBeNull();
  });

  it("switches git mode's branch from the picker, and offers Switch to main off main", async () => {
    const onWeek = gitOverview({ branch: "feature/week" });
    const calls = stubUpdates(onWeek, {
      [`POST ${branchUrl}`]: () => gitOverview({ branch: "feature/meals" }),
    });
    const { user } = renderApp("/settings/updates");

    const picker = await screen.findByLabelText("Switch to another branch");
    expect(
      within(picker)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Choose a branch", "feature/meals", "main"]);
    expect(screen.getByRole("button", { name: "Switch to main" })).toBeEnabled();

    await user.selectOptions(picker, "feature/meals");
    await user.click(screen.getByRole("button", { name: "Switch" }));

    expect((await screen.findByText("feature/meals")).tagName).toBe("STRONG");
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      expect.objectContaining({ path: branchUrl, body: { branch: "feature/meals" } }),
    ]);
  });

  it("says git mode went back to main when its branch was deleted", async () => {
    stubUpdates(
      gitOverview({
        branch: "main",
        returnedToMain: { branch: "feature/week", at: "2026-12-12T09:00:00.000Z" },
      }),
    );
    renderApp("/settings/updates");

    expect(
      await screen.findByText(
        "feature/week was deleted on the remote (likely merged), so this instance is back on main. Press Update to build main.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Switch to main" })).toBeNull();
  });

  it("hands a container the compose commands, and the image tag for a new major version", async () => {
    stubUpdates({
      ...overview,
      installMethod: "container",
      availability: "unsupported",
      latest: { ...overview.latest!, version: "2.0.0" },
      sameTrack: false,
    });
    renderApp("/settings/updates");

    expect(await screen.findByText("Update by pulling the image")).toBeVisible();
    expect(commandIn(screen.getByLabelText("Command to pull the image"))).toBe(
      "docker compose pull",
    );
    expect(commandIn(screen.getByLabelText("Command to restart on the new image"))).toBe(
      "docker compose up -d",
    );
    expect(screen.getByText(/Version 2\.0\.0 starts a new major version/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("leaves the new major version out on the same image tag track", async () => {
    stubUpdates({ ...overview, installMethod: "container", availability: "unsupported" });
    renderApp("/settings/updates");

    expect(await screen.findByText("Update by pulling the image")).toBeVisible();
    expect(screen.queryByText(/new major version/)).toBeNull();
  });

  it("hands over update-from-ui on and the one-liner while updating from Settings is off", async () => {
    // Before any release is found too: the one-liner names the repository, not a release.
    stubUpdates({ ...overview, latest: null, newer: false, availability: "switched-off" });
    renderApp("/settings/updates");

    const switchOn = await screen.findByLabelText("Command to switch updating from Settings on");
    expect(commandIn(switchOn)).toBe("sudo nothomealone update-from-ui on");
    expect(commandIn(screen.getByLabelText("Command to update with the install script"))).toBe(
      "curl -fsSL https://github.com/family-apps/nothomealone/releases/latest/download/install.sh | sudo bash",
    );
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("says an unsupported install can't update from Settings", async () => {
    stubUpdates({ ...overview, availability: "unsupported" });
    renderApp("/settings/updates");

    expect(
      await screen.findByText("This install can't update from Settings. Update it on the server."),
    ).toBeVisible();
  });

  it("hands over update-recover after an interrupted run", async () => {
    stubUpdates({ ...overview, run: runAt("installing", "interrupted", "interrupted") });
    renderApp("/settings/updates");

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("The last update was interrupted")).toBeVisible();
    expect(commandIn(within(alert).getByLabelText("Recovery command"))).toBe(
      "sudo nothomealone update-recover",
    );
    expect(screen.getByText("Interrupted")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("follows Install update through each step and the restart to its result", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current = overview;
    const succeeded = updatesWith(runAt("restarting", "succeeded"));
    const calls = stubUpdates(overview, {
      [`GET ${url}`]: () => current,
      [`POST ${installUrl}`]: () => accepted(updatesWith(runAt("downloading"))),
      [`GET ${runUrl}`]: runAnswers(
        updatesWith(runAt("checking")),
        updatesWith(runAt("backing-up")),
        updatesWith(runAt("installing")),
        updatesWith(runAt("restarting")),
        () => problem(problemTypes.serviceUnavailable, 503),
        () => {
          throw new TypeError("Failed to fetch");
        },
        () => {
          current = {
            ...overview,
            running: { ...overview.running, version: "1.4.0" },
            newer: false,
            run: succeeded.run,
          };
          return succeeded;
        },
      ),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));

    expect(
      await screen.findByRole("progressbar", { name: "Step 1 of 5: Downloading" }),
    ).toBeVisible();
    for (const step of [
      "Step 2 of 5: Checking the signature",
      "Step 3 of 5: Backing up",
      "Step 4 of 5: Installing",
      "Step 5 of 5: Restarting",
    ]) {
      await nextPoll();
      expect(await screen.findByRole("progressbar", { name: step })).toBeVisible();
    }
    expect(
      screen.getByText("The server is restarting. This page waits for it to come back."),
    ).toBeVisible();

    // The server is away while it restarts: a 503, then no answer at all.
    await nextPoll();
    await nextPoll();
    expect(screen.getByRole("progressbar", { name: "Step 5 of 5: Restarting" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();

    await nextPoll();
    expect(
      await screen.findByText("Version 1.4.0 is installed. Reload the page to use it."),
    ).toBeVisible();
    expect(screen.getAllByText("Succeeded").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Reload" })).toBeVisible();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(await screen.findAllByText("1.4.0")).not.toHaveLength(0);
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      expect.objectContaining({ path: installUrl, body: { version: "1.4.0" } }),
    ]);

    // Once it ended, the page stops asking.
    const polls = calls.filter((call) => call.path === runUrl).length;
    await nextPoll();
    expect(calls.filter((call) => call.path === runUrl)).toHaveLength(polls);
  });

  it("shows rolling back in a warning ProgressBar, then the rolled-back result", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubUpdates(overview, {
      [`POST ${installUrl}`]: () => accepted(updatesWith(runAt("downloading"))),
      [`GET ${runUrl}`]: runAnswers(
        updatesWith(runAt("rolling-back")),
        updatesWith(runAt("rolling-back", "rolled-back", "unhealthy")),
      ),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));
    await nextPoll();

    expect(await screen.findByRole("progressbar", { name: "Rolling back" })).toBeVisible();
    expect(
      screen.getByText("The new version didn't work, so the version before is being put back."),
    ).toBeVisible();

    await nextPoll();
    expect(
      await screen.findByText("Version 1.4.0 didn't start, so the version before is back."),
    ).toBeVisible();
    expect(screen.getAllByText("Rolled back").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("The new version started but didn't pass its health check.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Reload" })).toBeVisible();
  });

  it("shows a failed run's Badge and reason", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubUpdates(overview, {
      [`POST ${installUrl}`]: () => accepted(updatesWith(runAt("downloading"))),
      [`GET ${runUrl}`]: () => updatesWith(runAt("checking", "failed", "bad-signature")),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));
    await nextPoll();

    expect(
      await screen.findByText("Version 1.4.0 wasn't installed. Nothing changed."),
    ).toBeVisible();
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("The release's signature didn't match the signing keys.").length,
    ).toBeGreaterThan(0);
  });

  it.each([
    ["succeeded", "Succeeded"],
    ["rolled-back", "Rolled back"],
    ["failed", "Failed"],
  ] as const)("shows the last update that %s as a Badge", async (state, badge) => {
    stubUpdates({ ...overview, run: runAt("restarting", state) });
    renderApp("/settings/updates");

    await screen.findByText("Last update");
    const release = screen.getByRole("region", { name: "Release" });
    expect(within(release).getByText(badge)).toBeVisible();
  });

  it("names the versions in a migrations-missing reason", async () => {
    stubUpdates({ ...overview, run: runAt("checking", "failed", "migrations-missing") });
    renderApp("/settings/updates");

    expect(
      await screen.findByText(/^1\.4\.0 doesn't know some of this database's changes/),
    ).toBeVisible();
  });

  it("follows a run already going when the page opens", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubUpdates(
      { ...overview, run: runAt("backing-up") },
      { [`GET ${runUrl}`]: () => updatesWith(runAt("installing")) },
    );
    renderApp("/settings/updates");

    expect(
      await screen.findByRole("progressbar", { name: "Step 4 of 5: Installing" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
  });

  it("asks for the password when the install needs a recent sign-in, then installs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let confirmed = false;
    const calls = stubUpdates(overview, {
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      [`POST ${installUrl}`]: () =>
        confirmed
          ? accepted(updatesWith(runAt("downloading")))
          : problem(problemTypes.recentSignInRequired, 403),
      [`GET ${runUrl}`]: () => updatesWith(runAt("downloading")),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(
      await screen.findByRole("progressbar", { name: "Step 1 of 5: Downloading" }),
    ).toBeVisible();
    expect(calls.filter((call) => call.path === installUrl)).toHaveLength(2);
  });

  it("says so when the password isn't confirmed", async () => {
    stubUpdates(overview, {
      [`POST ${installUrl}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("Confirm your password to install the update.")).toBeVisible();
  });

  it("says when an update is already running", async () => {
    stubUpdates(overview, {
      [`POST ${installUrl}`]: () => problem(problemTypes.updateInProgress, 409),
    });
    const { user } = renderApp("/settings/updates");

    await user.click(await screen.findByRole("button", { name: "Install update" }));

    expect(await screen.findByText("An update is already running.")).toBeVisible();
  });

  it("says when the updates can't be loaded", async () => {
    stubUpdates(overview, { [`GET ${url}`]: () => problem("/problems/internal", 500) });
    renderApp("/settings/updates");

    expect(await screen.findByText("Couldn't load the updates.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
});
