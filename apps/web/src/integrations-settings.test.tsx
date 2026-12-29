import { problemTypes, type Connection } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebSurface } from "./shell/surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiCall } from "./test-app.tsx";

const annaId = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const url = "/api/v1/integrations/connections";

const homeAssistant: Connection = {
  id: "c1",
  kind: "integration-session",
  name: "Home Assistant",
  madeBy: annaId,
  memberId: null,
  createdAt: "2026-10-03T10:00:00.000Z",
  lastUsedAt: "2026-12-12T11:58:00.000Z",
  modules: [
    { key: "calendar", permission: "view" },
    { key: "shopping-list", permission: "none" },
    { key: "tasks", permission: "view" },
  ],
  abilities: { sendNotifications: true, createTasks: true, knowWhoIsHome: false },
};

const claude: Connection = {
  ...homeAssistant,
  id: "c2",
  kind: "assistant",
  name: "Claude",
  memberId: annaId,
  lastUsedAt: null,
  modules: [{ key: "tasks", permission: "edit" }],
  abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: false },
};

const surface = (key: WebSurface["key"], navLabelKey: string): WebSurface => ({
  key,
  navLabelKey,
  navIcon: "calendar",
  routes: () => [],
});
const surfaces = [
  surface("calendar", "calendar:name"),
  surface("shopping-list", "shopping-list:name"),
  surface("tasks", "tasks:name"),
];

function open(
  connections: () => unknown,
  overrides: Record<string, (call: ApiCall) => unknown> = {},
) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => ({
      members: [
        {
          id: annaId,
          username: "anna",
          displayName: "Anna",
          role: "parent",
          isAdmin: true,
          state: "active",
          colour: "teal",
          customColour: null,
          avatarUrl: null,
          birthday: null,
        },
      ],
    }),
    "GET /api/v1/modules": () => ({ modules: [] }),
    "GET /api/v1/integrations/assistant-settings": () => ({ allowed: true, modules: ["tasks"] }),
    "GET /api/v1/webhooks": () => ({ webhooks: [] }),
    [`GET ${url}`]: connections,
    ...overrides,
  });
  return { calls, ...renderApp("/settings/integrations", surfaces) };
}

const bodyOf = (calls: readonly ApiCall[], method: string) =>
  calls.find((call) => call.method === method && call.path.startsWith(url))?.body;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Settings › Integrations", () => {
  it("changes what assistants may be offered, and names those it ends before turning them off", async () => {
    const settings = "/api/v1/integrations/assistant-settings";
    const { calls, user } = open(() => ({ connections: [claude] }), {
      [`PUT ${settings}`]: ({ body }) => body,
    });
    const saved = () => calls.filter(({ method }) => method === "PUT").map(({ body }) => body);

    await user.click(await screen.findByRole("button", { name: "Calendar" }));
    await waitFor(() => {
      expect(saved()).toEqual([{ allowed: true, modules: ["calendar", "tasks"] }]);
    });

    await user.click(screen.getByRole("switch", { name: "Members can connect an assistant" }));
    const asked = await screen.findByRole("dialog", { name: "End 1 assistant?" });
    expect(asked).toHaveTextContent("Claude (Anna) stops working at once.");
    expect(saved()).toHaveLength(1);
    await user.click(within(asked).getByRole("button", { name: "End 1 assistant" }));
    await waitFor(() => {
      expect(saved()[1]).toMatchObject({ allowed: false });
    });
  });

  it("connects an app and shows its token once, with the server's address", async () => {
    const { calls, user } = open(() => ({ connections: [] }), {
      [`POST ${url}`]: () =>
        Response.json({ connection: homeAssistant, token: "nha_is_secret" }, { status: 201 }),
    });

    await user.click(await screen.findByRole("button", { name: "Connect an app" }));
    const form = await screen.findByRole("dialog", { name: "Connect an app" });
    await user.click(within(form).getByRole("button", { name: "Make the token" }));
    expect(within(form).getByText("Give it a name.")).toBeInTheDocument();
    expect(bodyOf(calls, "POST")).toBeUndefined();

    await user.type(within(form).getByRole("textbox", { name: "Name" }), " Home Assistant ");
    await user.click(within(form).getByRole("switch", { name: "Create tasks" }));
    await user.click(
      within(form).getByRole("switch", { name: "Know which places members are at" }),
    );
    // Without Tasks it can't create them, whatever was chosen before.
    await user.click(within(form).getByRole("checkbox", { name: "Tasks" }));
    expect(within(form).getByRole("switch", { name: "Create tasks" })).toBeDisabled();
    await user.click(within(form).getByRole("button", { name: "Make the token" }));

    const token = await screen.findByRole("dialog", { name: "Home Assistant is ready to connect" });
    expect(within(token).getByRole("textbox", { name: "Token" })).toHaveTextContent(
      "nha_is_secret",
    );
    expect(within(token).getByRole("textbox", { name: "Address" })).toHaveTextContent(
      window.location.origin,
    );
    expect(bodyOf(calls, "POST")).toEqual({
      name: "Home Assistant",
      modules: { calendar: "view", "shopping-list": "view", tasks: "none" },
      abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: true },
    });

    await user.keyboard("{Escape}");
    expect(screen.getByText("nha_is_secret")).toBeInTheDocument();
    await user.click(within(token).getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByText("nha_is_secret")).not.toBeInTheDocument();
    });
  });

  it("lists what an app may reach and when it was used, and changes it, new token included", async () => {
    const { calls, user } = open(() => ({ connections: [homeAssistant] }), {
      [`PATCH ${url}/c1`]: () => homeAssistant,
      [`POST ${url}/c1/token`]: () => ({ connection: homeAssistant, token: "nha_is_new" }),
    });

    const row = await screen.findByRole("button", { name: /^Home Assistant/ });
    expect(row).toHaveTextContent(
      "Made by Anna · reads: Calendar, Tasks · sends notifications, creates tasks",
    );
    expect(row).toHaveTextContent("Used 2 minutes ago");
    await user.click(row);
    let form = await screen.findByRole("dialog", { name: "Home Assistant" });
    await user.click(within(form).getByRole("checkbox", { name: "Calendar" }));

    // What was changed before the new token is still there after it.
    await user.click(within(form).getByRole("button", { name: "New token" }));
    const token = await screen.findByRole("dialog", { name: "The new token for Home Assistant" });
    expect(within(token).getByRole("textbox", { name: "Token" })).toHaveTextContent("nha_is_new");
    await user.click(within(token).getByRole("button", { name: "Done" }));
    form = await screen.findByRole("dialog", { name: "Home Assistant" });
    await user.click(within(form).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Home Assistant saved")).toBeInTheDocument();
    expect(bodyOf(calls, "PATCH")).toEqual({
      name: "Home Assistant",
      modules: { calendar: "none", "shopping-list": "none", tasks: "view" },
      abilities: { sendNotifications: true, createTasks: true, knowWhoIsHome: false },
    });
  });

  it("ends an app only once confirmed, by the admin's sign-in too", async () => {
    let connections = [homeAssistant];
    let signInConfirmed = false;
    const { user } = open(() => ({ connections }), {
      [`DELETE ${url}/c1`]: () => {
        if (!signInConfirmed) return problem(problemTypes.recentSignInRequired, 403);
        connections = [];
        return new Response(null, { status: 204 });
      },
    });

    await user.click(await screen.findByRole("button", { name: /^Home Assistant/ }));
    await user.click(await screen.findByRole("button", { name: "End" }));
    expect(connections).toHaveLength(1);
    await user.click(await screen.findByRole("button", { name: "End the connection" }));

    const confirmation = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(confirmation).getByRole("button", { name: "Cancel" }));
    expect(
      await screen.findByText("Confirm it's you to change what is connected."),
    ).toBeInTheDocument();
    signInConfirmed = true;
    await user.click(screen.getByRole("button", { name: "End the connection" }));

    expect(await screen.findByText("No apps connected")).toBeInTheDocument();
    expect(screen.getByText("Home Assistant ended")).toBeInTheDocument();
  });

  it("shows a member's assistant to end, but not to change, and says when it ended already", async () => {
    const { user } = open(() => ({ connections: [claude] }), {
      [`DELETE ${url}/c2`]: () => problem(problemTypes.notFound, 404),
    });

    const row = await screen.findByRole("button", { name: /Claude/ });
    expect(row).toHaveTextContent("Acts as Anna · Tasks");
    expect(row).toHaveTextContent("Never used");
    await user.click(row);
    const dialog = await screen.findByRole("dialog", { name: "Claude, acting as Anna" });
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "End" }));
    await user.click(await screen.findByRole("button", { name: "End the connection" }));

    expect(await screen.findByText("This connection has already ended.")).toBeInTheDocument();
  });

  it("offers to try again when the connections can't be loaded", async () => {
    let fails = true;
    const { user } = open(() => (fails ? problem("/problems/internal", 500) : { connections: [] }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The connections couldn't be loaded.");
    fails = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No apps connected")).toBeInTheDocument();
  });
});
