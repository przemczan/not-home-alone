import { problemTypes, type ModuleEntry, type Permission } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modulesQueryKey } from "./api/modules.ts";
import { FIXTURE_KEY, fixtureSurface } from "../test/fixture-surface.tsx";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const fixture = (on: boolean, permission: Permission = "edit"): ModuleEntry => ({
  key: FIXTURE_KEY,
  on,
  requires: [],
  permission,
});

/** A module with no web surface, which Settings › Modules names by its key. */
const bare: ModuleEntry = { key: "bare-module", on: false, requires: [], permission: "edit" };

const tasks = (on: boolean): ModuleEntry => ({
  key: "tasks",
  on,
  requires: [],
  permission: "edit",
});
const rewards = (on: boolean): ModuleEntry => ({
  key: "rewards",
  on,
  requires: ["tasks"],
  permission: "edit",
});

describe("a module's navigation entry", () => {
  it.each(["edit", "view"] as const)(
    "shows while the module is on, with %s",
    async (permission) => {
      stubApi({
        "GET /api/v1/session": () => signedInAs(),
        "GET /api/v1/modules": () => ({ modules: [fixture(true, permission)] }),
      });
      const { user } = renderApp("/", [fixtureSurface]);

      const nav = await screen.findByRole("navigation", { name: "Main" });
      await user.click(await within(nav).findByRole("link", { name: "Fixture notes" }));

      expect(await screen.findByRole("heading", { name: "Fixture notes page" })).toBeVisible();
    },
  );

  it.each([
    ["the module is switched off", fixture(false)],
    ["the member has none on it", fixture(true, "none")],
  ])("hides while %s", async (_case, module) => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [module] }),
    });
    const { queryClient } = renderApp("/", [fixtureSurface]);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(queryClient.getQueryState(modulesQueryKey)?.status).toBe("success");
    });
    expect(within(nav).queryByRole("link", { name: "Fixture notes" })).toBeNull();
  });
});

describe("a module's pages", () => {
  it("say the module is switched off while it is", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [fixture(false)] }),
    });
    const { router } = renderApp(`/${FIXTURE_KEY}`, [fixtureSurface]);

    expect(await screen.findByText("Fixture notes is switched off")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Fixture notes" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Modules" })).toHaveAttribute(
      "href",
      "/settings/modules",
    );
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("heading", { name: "Fixture notes page" })).toBeNull();
    expect(router.state.location.pathname).toBe(`/${FIXTURE_KEY}`);
  });

  it("are not available to a member with none", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ role: "child", isAdmin: false }),
      "GET /api/v1/modules": () => ({ modules: [fixture(true, "none")] }),
    });
    renderApp(`/${FIXTURE_KEY}`, [fixtureSurface]);

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(screen.getByText("This isn't open to you")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Open Modules" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Fixture notes page" })).toBeNull();
  });
});

describe("Settings › Modules", () => {
  it("lets an admin switch each module", async () => {
    let on = true;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [fixture(on), bare] }),
      [`PUT /api/v1/modules/${FIXTURE_KEY}/switch`]: () => {
        on = false;
        return fixture(on);
      },
    });
    const { user } = renderApp("/", [fixtureSurface]);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    // On a phone Settings is in the More sheet.
    await user.click(within(nav).getByRole("button", { name: "More" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "More" })).getByRole("link", { name: "Settings" }),
    );

    const list = await screen.findByRole("list", { name: "Modules" });
    const fixtureSwitch = within(list).getByRole("switch", { name: "Fixture notes" });
    expect(fixtureSwitch).toBeChecked();
    expect(within(list).getByRole("switch", { name: "bare-module" })).not.toBeChecked();

    await user.click(fixtureSwitch);

    await waitFor(() => {
      expect(fixtureSwitch).not.toBeChecked();
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ on: false });
    expect(within(nav).queryByRole("link", { name: "Fixture notes" })).toBeNull();
  });

  it("asks for the password when the server wants a recent sign-in, then switches", async () => {
    let confirmed = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [{ ...bare, on: confirmed }] }),
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      "PUT /api/v1/modules/bare-module/switch": () =>
        confirmed ? { ...bare, on: true } : problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/modules");

    await user.click(await screen.findByRole("switch", { name: "bare-module" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "bare-module" })).toBeChecked();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when there are no modules yet", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
    });
    renderApp("/settings/modules");

    expect(await screen.findByText("No modules yet.")).toBeVisible();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("is hidden from a member who isn't an admin, and refuses them", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      "GET /api/v1/modules": () => ({ modules: [fixture(true)] }),
    });
    const { user } = renderApp("/settings/modules", [fixtureSurface]);

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(screen.getByText("This isn't open to you")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Open Modules" })).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog", { name: "More" });
    expect(within(sheet).getByRole("link", { name: "Members" })).toBeVisible();
    expect(within(sheet).queryByRole("link", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("names each module, and says what a module needs while it is off", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [tasks(false), rewards(false)] }),
    });
    renderApp("/settings/modules");

    const list = await screen.findByRole("list", { name: "Modules" });
    expect(within(list).getByRole("switch", { name: "Tasks" })).toBeEnabled();
    const rewardsSwitch = within(list).getByRole("switch", { name: "Rewards" });
    expect(rewardsSwitch).not.toBeChecked();
    expect(rewardsSwitch).toBeDisabled();
    expect(rewardsSwitch).toHaveAccessibleDescription("Needs Tasks");
  });

  it("asks before switching off a module others need, naming them, then switches", async () => {
    let switched = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({
        modules: switched ? [tasks(false), rewards(false)] : [tasks(true), rewards(true)],
      }),
      "PUT /api/v1/modules/tasks/switch": () => {
        switched = true;
        return tasks(false);
      },
    });
    const { user } = renderApp("/settings/modules");

    await user.click(await screen.findByRole("switch", { name: "Tasks" }));
    const dialog = await screen.findByRole("dialog", { name: "Switch off Tasks?" });
    expect(dialog).toHaveAccessibleDescription(
      "Rewards needs Tasks, so it is switched off too. Nothing is deleted.",
    );
    expect(calls.some((call) => call.method === "PUT")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Switch off" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "PUT")).toEqual([
      expect.objectContaining({ path: "/api/v1/modules/tasks/switch", body: { on: false } }),
    ]);
    // The modules are read again, so Rewards, switched off with Tasks, shows off too.
    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Rewards" })).not.toBeChecked();
    });
    expect(screen.getByRole("switch", { name: "Tasks" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Rewards" })).toHaveAccessibleDescription(
      "Needs Tasks",
    );
  });

  it("switches nothing when the admin cancels", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [tasks(true), rewards(true)] }),
    });
    const { user } = renderApp("/settings/modules");

    await user.click(await screen.findByRole("switch", { name: "Tasks" }));
    const dialog = await screen.findByRole("dialog", { name: "Switch off Tasks?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByRole("switch", { name: "Tasks" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Rewards" })).toBeChecked();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("switches off a module nothing on needs without asking", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [tasks(true), rewards(false)] }),
      "PUT /api/v1/modules/tasks/switch": () => tasks(false),
    });
    const { user } = renderApp("/settings/modules");

    await user.click(await screen.findByRole("switch", { name: "Tasks" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "PUT")).toBe(true);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says which module to switch on first when the server refuses", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      // Tasks went off meanwhile, unseen by this screen.
      "GET /api/v1/modules": () => ({ modules: [tasks(true), rewards(false)] }),
      "PUT /api/v1/modules/rewards/switch": () =>
        problem(problemTypes.moduleRequiresModule, 409, { reasons: ["tasks"] }),
    });
    const { user } = renderApp("/settings/modules");

    await user.click(await screen.findByRole("switch", { name: "Rewards" }));

    expect(await screen.findByText("Switch on Tasks first.")).toBeVisible();
  });
});
