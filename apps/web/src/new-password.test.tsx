import { problemTypes } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionQueryKey } from "./api/session.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("replacing a one-time password", () => {
  it("leads every page here until the member has chosen their own password, then goes home", async () => {
    let session = signedInAs(
      { passwordChangeRequired: true },
      { name: "Kowalscy", timeZone: "Europe/Warsaw" },
    );
    let attempts = 0;
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/account/one-time-password/replace": () => {
        attempts += 1;
        if (attempts === 1) {
          return problem(problemTypes.passwordRejected, 422, { reasons: ["unchanged"] });
        }
        session = signedInAs({ passwordChangeRequired: false });
        return session;
      },
    });
    const { user, router } = renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/new-password");
    // Nowhere else to go: no navigation, no account menu.
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Account: Anna" })).toBeNull();
    // The app bar shows the full logo here, never the family's name.
    expect(
      within(screen.getByRole("banner")).getByRole("img", { name: "NotHomeAlone" }),
    ).toBeVisible();
    expect(screen.queryByText("Kowalscy")).toBeNull();

    await user.type(screen.getByLabelText("New password"), "the one-time one");
    await user.click(screen.getByRole("button", { name: "Save password" }));
    expect(
      await screen.findByText("Choose a password other than the one-time password."),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/new-password");

    await user.clear(screen.getByLabelText("New password"));
    await user.type(screen.getByLabelText("New password"), "blue kite over the river");
    await user.click(screen.getByRole("button", { name: "Save password" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({
      password: "blue kite over the river",
    });
  });

  it("checks the length before asking the server", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ passwordChangeRequired: true }),
    });
    const { user } = renderApp("/account/new-password");

    await user.type(await screen.findByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: "Save password" }));

    expect(
      await screen.findByText("The password is too short. Use at least 12 characters."),
    ).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("lets the member sign out instead", async () => {
    let session = signedInAs({ passwordChangeRequired: true });
    stubApi({
      "GET /api/v1/session": () => session,
      "DELETE /api/v1/session": () => {
        session = signedOut();
        return session;
      },
    });
    const { user, router } = renderApp("/account/new-password");

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("opens the page asked for when only a restored copy still asks for a new password", async () => {
    stubApi({
      // Answered a moment later, as a real server is, while the restored copy is all there is.
      "GET /api/v1/session": async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return signedInAs({ passwordChangeRequired: false });
      },
      "GET /api/v1/modules": () => ({ modules: [] }),
      "GET /api/v1/account/sessions": () => ({ sessions: [] }),
    });
    const { router, queryClient } = renderApp("/account/sessions");
    // As restoring the offline copy does: data from before the password was replaced, out of date.
    queryClient.setQueryData(sessionQueryKey, signedInAs({ passwordChangeRequired: true }));
    void queryClient.invalidateQueries({ refetchType: "none" });

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/sessions");
  });

  it("goes home when there is nothing to replace", async () => {
    stubApi({ "GET /api/v1/session": () => signedInAs() });
    const { router } = renderApp("/account/new-password");

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });
});
