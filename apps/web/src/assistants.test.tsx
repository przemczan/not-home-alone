import { problemTypes, type Assistant } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appNavigation } from "./api/app-sign-in.ts";
import type { WebSurface } from "./shell/surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiCall } from "./test-app.tsx";

const surface = (key: WebSurface["key"], navLabelKey: string): WebSurface => ({
  key,
  navLabelKey,
  navIcon: "calendar",
  routes: () => [],
});
const surfaces = [
  surface("calendar", "calendar:name"),
  surface("tasks", "tasks:name"),
  surface("chat", "chat:name"),
];

let assign: ReturnType<typeof vi.fn<(url: string) => void>>;

beforeEach(() => {
  // jsdom can't leave the page; the assistant's link is only asked for.
  assign = vi.fn<(url: string) => void>();
  vi.spyOn(appNavigation, "assign").mockImplementation(assign);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(path: string, answers: Record<string, (call: ApiCall) => unknown>) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => ({ members: [] }),
    "GET /api/v1/modules": () => ({ modules: [] }),
    ...answers,
  });
  return { calls, ...renderApp(path, surfaces) };
}

describe("connecting an assistant", () => {
  const signIn = "/api/v1/assistant-sign-in";
  const path = `/connect-assistant?${new URLSearchParams({
    response_type: "code",
    client_id: "claude",
    redirect_uri: "https://claude.ai/callback",
    state: "123",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
  }).toString()}`;
  const checked = {
    appName: "Claude",
    returnHost: "claude.ai",
    onThisComputer: false,
    refusal: null,
    modules: ["calendar", "tasks", "chat"],
    cancelTo: "https://claude.ai/callback?error=access_denied",
  };

  it("says who asks, starts Chat and outside calendars off, and allows what is ticked", async () => {
    const { calls, user } = open(path, {
      [`GET ${signIn}`]: () => checked,
      [`POST ${signIn}`]: () => ({ redirectTo: "https://claude.ai/callback?code=once" }),
    });

    await screen.findByRole("heading", { level: 1, name: "Connect Claude to your account?" });
    expect(screen.getByText("claude.ai")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Chat" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Outside calendars" })).not.toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "Calendar" }));
    await user.click(screen.getByRole("checkbox", { name: "Tasks" }));
    expect(screen.getByRole("button", { name: "Allow" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Tasks" }));
    await user.click(screen.getByRole("button", { name: "Allow" }));

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("https://claude.ai/callback?code=once");
    });
    expect(calls.find(({ method }) => method === "POST")?.body).toEqual({
      clientId: "claude",
      redirectUri: "https://claude.ai/callback",
      state: "123",
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      codeChallengeMethod: "S256",
      modules: ["tasks"],
      outsideCalendars: false,
    });
  });

  it("warns about an app on this computer, and Cancel goes back without allowing", async () => {
    const { calls, user } = open(path, {
      [`GET ${signIn}`]: () => ({ ...checked, onThisComputer: true, returnHost: "localhost" }),
    });
    expect(
      await screen.findByText("Go on only if you just started this on this computer"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(assign).toHaveBeenCalledWith(checked.cancelTo);
    expect(calls.some(({ method }) => method === "POST")).toBe(false);
  });

  it("offers nothing to allow while assistants aren't allowed", async () => {
    open(path, { [`GET ${signIn}`]: () => ({ ...checked, refusal: "not-allowed", modules: [] }) });
    await screen.findByRole("heading", { level: 1, name: "Assistants aren't allowed yet" });
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    expect(screen.getByRole("button", { name: "Back to claude.ai" })).toBeVisible();
  });

  it("never offers a way back to an app the server doesn't trust", async () => {
    open(path, {
      [`GET ${signIn}`]: () => problem(problemTypes.assistantSignInInvalid, 400),
    });
    await screen.findByRole("heading", { level: 1, name: "This link doesn't work" });
    expect(screen.getByRole("button", { name: "Go to Today" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Back to|Cancel/ })).toBeNull();
  });
});

describe("Account › Assistants", () => {
  const url = "/api/v1/account/assistants";
  const claude: Assistant = {
    id: "c1",
    name: "Claude",
    createdAt: "2026-10-30T10:00:00.000Z",
    lastUsedAt: null,
    modules: ["tasks"],
    outsideCalendars: false,
  };
  const own = {
    assistants: [claude],
    allowed: true,
    offeredModules: ["calendar", "tasks"],
    address: "https://nas.local/mcp",
  };

  it("changes what an assistant may use, and ends it once confirmed", async () => {
    const { calls, user } = open("/account/assistants", {
      [`GET ${url}`]: () => own,
      [`PATCH ${url}/c1`]: () => claude,
      [`DELETE ${url}/c1`]: () => new Response(null, { status: 204 }),
    });

    await user.click(await screen.findByRole("button", { name: /^Claude/ }));
    const form = await screen.findByRole("dialog", { name: "Claude" });
    await user.click(within(form).getByRole("checkbox", { name: "Calendar" }));
    await user.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(calls.find(({ method }) => method === "PATCH")?.body).toEqual({
        modules: ["calendar", "tasks"],
        outsideCalendars: false,
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await user.click(screen.getByRole("button", { name: /^Claude/ }));
    await user.click(await screen.findByRole("button", { name: "End" }));
    expect(calls.some(({ method }) => method === "DELETE")).toBe(false);
    await user.click(await screen.findByRole("button", { name: "End the connection" }));
    await waitFor(() => {
      expect(calls.some(({ method }) => method === "DELETE")).toBe(true);
    });
  });

  it("lets a member save after a module they ticked went off offer", async () => {
    let offeredModules = own.offeredModules;
    const { calls, user } = open("/account/assistants", {
      [`GET ${url}`]: () => ({ ...own, offeredModules }),
      [`PATCH ${url}/c1`]: () => problem(problemTypes.assistantModuleNotOffered, 409),
    });
    await user.click(await screen.findByRole("button", { name: /^Claude/ }));
    await user.click(await screen.findByRole("checkbox", { name: "Calendar" }));
    offeredModules = ["tasks"];
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(screen.queryByRole("checkbox", { name: "Calendar" })).toBeNull();
    });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(calls.filter(({ method }) => method === "PATCH").at(-1)?.body).toEqual({
        modules: ["tasks"],
        outsideCalendars: false,
      });
    });
  });

  it("shows the address, and which assistants can't connect to it and why", async () => {
    open("/account/assistants", { [`GET ${url}`]: () => ({ ...own, assistants: [] }) });
    expect(await screen.findByText("https://nas.local/mcp")).toBeVisible();
    expect(
      screen.getByText("Claude on the web, in the desktop app and on the phone can't connect"),
    ).toBeVisible();
    expect(screen.getByText(/nas\.local is an address inside your home network/)).toBeVisible();
  });
});
