import { problemTypes } from "@nothomealone/contracts";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("joining by an invitation", () => {
  it("takes the token off the address, then signs the new member in and goes home", async () => {
    window.history.replaceState(null, "", "/join#invite-token");
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: "Kowalscy" }),
      "POST /api/v1/invitations/accept": () => {
        session = signedInAs({
          username: "ola",
          displayName: "Ola",
          role: "child",
          isAdmin: false,
        });
        return session;
      },
    });
    const { user, router } = renderApp("/join");

    expect(
      await screen.findByText(
        "You're joining as a Child. Choose your username and your name, then a passkey or a password.",
      ),
    ).toBeVisible();
    expect(screen.getByText("Family: Kowalscy")).toBeVisible();
    expect(window.location.hash).toBe("");
    expect(calls.find((call) => call.path === "/api/v1/invitations/inspect")?.body).toEqual({
      token: "invite-token",
    });

    await user.type(screen.getByLabelText("Username"), "ola");
    await user.type(screen.getByLabelText("Display name"), "Ola");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Join" }));
    expect(
      await screen.findByText("The password is too short. Use at least 12 characters."),
    ).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/invitations/accept")).toBe(false);

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "blue kite over the river");
    await user.click(screen.getByRole("button", { name: "Join" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(calls.find((call) => call.path === "/api/v1/invitations/accept")?.body).toEqual({
      token: "invite-token",
      username: "ola",
      displayName: "Ola",
      password: "blue kite over the river",
    });
  });

  it("says a username is taken", async () => {
    window.history.replaceState(null, "", "/join#invite-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => ({ role: "parent", familyName: null }),
      "POST /api/v1/invitations/accept": () => problem(problemTypes.usernameTaken, 409),
    });
    const { user } = renderApp("/join");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Display name"), "Anna");
    await user.type(screen.getByLabelText("Password"), "blue kite over the river");
    await user.click(screen.getByRole("button", { name: "Join" }));

    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    expect(screen.queryByText(/^Family:/)).toBeNull();
  });

  it("says when the invitation doesn't work", async () => {
    window.history.replaceState(null, "", "/join#used-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/invitations/inspect": () => problem(problemTypes.invitationInvalid, 410),
    });
    renderApp("/join");

    expect(
      await screen.findByRole("heading", { name: "This invitation doesn't work" }),
    ).toBeVisible();
  });

  it("asks for the link when the address has none", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut() });
    renderApp("/join");

    expect(await screen.findByRole("heading", { name: "Open your invitation" })).toBeVisible();
  });
});
