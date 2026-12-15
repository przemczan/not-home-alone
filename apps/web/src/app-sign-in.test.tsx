import { problemTypes } from "@nothomealone/contracts";
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appNavigation } from "./api/app-sign-in.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

// The links the server allows are fixed in the contracts and empty for now: each test sets its own.
const allowed = vi.hoisted((): string[] => []);
vi.mock("@nothomealone/contracts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@nothomealone/contracts")>()),
  appSignInRedirectUris: allowed,
}));

let assign: ReturnType<typeof vi.fn<(url: string) => void>>;

beforeEach(() => {
  // jsdom can't leave the page; the app's link is only asked for.
  assign = vi.fn<(url: string) => void>();
  vi.spyOn(appNavigation, "assign").mockImplementation(assign);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  allowed.length = 0;
});

const appLink = "nothomealone://sign-in";
const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const codes = "/api/v1/app-sign-in/codes";

function pathFor(search: Record<string, string>): string {
  return `/app-sign-in?${new URLSearchParams(search).toString()}`;
}

const valid = {
  redirect_uri: appLink,
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "a1B2-c3D4_e5",
};

describe("signing in the native app", () => {
  it("asks first, then issues a code and goes to the app's link with it", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`POST ${codes}`]: () => ({ redirectTo: `${appLink}?code=one-time&state=a1B2-c3D4_e5` }),
    });
    const { user } = renderApp(pathFor(valid));

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sign in to the NotHomeAlone app as Anna?",
      }),
    ).toBeVisible();
    // Standalone: no navigation, no account menu.
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledWith(`${appLink}?code=one-time&state=a1B2-c3D4_e5`);
    });
    expect(calls.filter((call) => call.method === "POST")).toEqual([
      expect.objectContaining({
        path: codes,
        body: {
          redirectUri: appLink,
          codeChallenge: challenge,
          codeChallengeMethod: "S256",
          state: "a1B2-c3D4_e5",
        },
      }),
    ]);
  });

  it("keeps a state that reads as a number as the app's text", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`POST ${codes}`]: () => ({ redirectTo: `${appLink}?code=one-time&state=12345` }),
    });
    const { user } = renderApp(pathFor({ ...valid, state: "12345" }));

    await user.click(await screen.findByRole("button", { name: "Continue" }));

    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledOnce();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ state: "12345" });
  });

  it("says a link the server doesn't allow isn't allowed, and stays", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`POST ${codes}`]: () => problem(problemTypes.appSignInRedirectInvalid, 400),
    });
    const { user, router } = renderApp(
      pathFor({ ...valid, redirect_uri: "https://app.example.test/sign-in" }),
    );

    await user.click(await screen.findByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This app link isn't allowed.");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(assign).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/app-sign-in");
  });

  it.each([
    ["a challenge too short", { ...valid, code_challenge: "too-short" }],
    [
      "a challenge that isn't base64url",
      { ...valid, code_challenge: `${challenge.slice(0, 42)}+` },
    ],
    ["the plain method", { ...valid, code_challenge_method: "plain" }],
    ["no state", { ...valid, state: "" }],
    ["no link", { ...valid, redirect_uri: "" }],
  ])("says the link doesn't work with %s, and asks nothing", async (_, search) => {
    const calls = stubApi({ "GET /api/v1/session": () => signedInAs() });
    const { user, router } = renderApp(pathFor(search));

    expect(
      await screen.findByRole("heading", { level: 1, name: "This app link doesn't work" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Go home" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("says the link doesn't work when a value is missing altogether", async () => {
    stubApi({ "GET /api/v1/session": () => signedInAs() });
    renderApp(
      pathFor({ redirect_uri: appLink, code_challenge: challenge, code_challenge_method: "S256" }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "This app link doesn't work" }),
    ).toBeVisible();
  });

  it("goes back to an allowed app link as denied when cancelled", async () => {
    allowed.push(appLink);
    const calls = stubApi({ "GET /api/v1/session": () => signedInAs() });
    const { user } = renderApp(pathFor(valid));

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(assign).toHaveBeenCalledWith(`${appLink}?error=access_denied&state=a1B2-c3D4_e5`);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("goes home when cancelled with a link the server doesn't allow", async () => {
    const calls = stubApi({ "GET /api/v1/session": () => signedInAs() });
    const { user, router } = renderApp(
      pathFor({ ...valid, redirect_uri: "https://app.example.test/sign-in" }),
    );

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(assign).not.toHaveBeenCalled();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("has a signed-out member sign in first, then comes back with the app's whole link", async () => {
    let session = signedOut();
    stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session": () => {
        session = signedInAs();
        return session;
      },
    });
    const { user, router } = renderApp(pathFor(valid));

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");

    await user.type(screen.getByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sign in to the NotHomeAlone app as Anna?",
      }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/app-sign-in");
    expect(router.state.location.search).toEqual(valid);
  });
});
