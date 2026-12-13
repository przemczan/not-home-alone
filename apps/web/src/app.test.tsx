import { problemTypes, type AddedMember, type SetupLinkDetails } from "@nothomealone/contracts";
import { THEME_STORAGE_KEY } from "@nothomealone/design-system";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const members = {
  members: [
    {
      id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
      username: "anna",
      displayName: "Anna",
      role: "parent",
      isAdmin: true,
      state: "active",
      colour: "teal",
      avatarUrl: null,
      birthday: null,
    },
    {
      id: "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f",
      username: "ola",
      displayName: "Ola",
      role: "child",
      isAdmin: false,
      state: "active",
      colour: "orange",
      avatarUrl: null,
      birthday: null,
    },
  ],
};

const added: AddedMember = {
  member: {
    id: "2d8b6f3a-4e5c-4d7e-8f1a-2b3c4d5e6f7a",
    username: "kuba",
    displayName: "Kuba",
    role: "child",
    isAdmin: false,
    state: "setup-pending",
    colour: "green",
    avatarUrl: null,
    birthday: null,
  },
  setupLink: { url: "http://localhost/setup#kuba-token", expiresAt: "2026-12-19T10:00:00.000Z" },
};

describe("the guard", () => {
  it("leads any page to set-up before the first admin exists", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut(true) });
    const { router } = renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Open your set-up link" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/setup");
  });

  it("leads a signed-out caller to sign-in, and back to the page after", async () => {
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session": () => {
        session = signedInAs();
        return session;
      },
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
    });
    const { router, user } = renderApp("/members");

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toEqual({ next: "/members" });

    await user.type(screen.getByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Members" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/members");
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      username: "anna",
      password: "correct horse battery",
      sharedDevice: false,
    });
  });

  it("signs in on a shared device when the member says so", async () => {
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session": () => {
        session = signedInAs();
        return { ...session, sharedDevice: true };
      },
    });
    const { user } = renderApp("/sign-in");

    const shared = await screen.findByRole("checkbox", { name: "This is a shared device" });
    expect(shared).not.toBeChecked();
    expect(shared).toHaveAccessibleDescription(
      "You're signed out after 1 hour unused and 12 hours at most. Choose this on a computer others use too.",
    );
    await user.type(screen.getByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(shared);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      username: "anna",
      password: "correct horse battery",
      sharedDevice: true,
    });
  });

  it("never follows a next path that leaves the app", async () => {
    let session = signedOut();
    stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session": () => {
        session = signedInAs();
        return session;
      },
    });
    const { router, user } = renderApp("/sign-in?next=%2F%2Felsewhere.example");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(router.state.location.href).toBe("/");
  });

  it("says a failed sign-in is a wrong username or password", async () => {
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/session": () => problem(problemTypes.signInFailed, 401),
    });
    const { user } = renderApp("/sign-in");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "wrong password!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The username or password is wrong.",
    );
  });
});

describe("the sign-in page", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it.each(["light", "dark"] as const)(
    "shows the full logo drawn for the %s theme",
    async (theme) => {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      stubApi({ "GET /api/v1/session": () => signedOut() });
      renderApp("/sign-in");

      const logo = await screen.findByRole("img", { name: "NotHomeAlone" });
      expect(logo).toHaveAttribute("src", expect.stringContaining(`logo-full-${theme}.svg`));
    },
  );
});

describe("the header", () => {
  it("shows the member and signs them out", async () => {
    let session = signedInAs({ displayName: "Anna" });
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "DELETE /api/v1/session": () => {
        session = signedOut();
        return session;
      },
    });
    const { router, user } = renderApp("/");

    const account = await screen.findByRole("button", { name: "Account: Anna" });
    expect(screen.getByRole("banner")).toContainElement(account);

    await user.click(account);
    expect(screen.getByRole("menuitem", { name: "Members" })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(screen.queryByRole("button", { name: /^Account: / })).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });
});

describe("the set-up page", () => {
  const firstAdminLink: SetupLinkDetails = {
    purpose: "first-admin",
    familyName: null,
    serverTimeZone: "Europe/Warsaw",
  };

  it("takes the token off the address and sets up the first admin, then the family", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let session = signedOut(true);
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      "POST /api/v1/setup": () => {
        session = signedInAs({}, { name: "Kowalscy", timeZone: "Europe/Warsaw" });
        return session;
      },
    });
    const { router, user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
    expect(screen.getByText("Step 1 of 2")).toBeVisible();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/setup");
    expect(calls.find((call) => call.path === "/api/v1/setup-links/inspect")?.body).toEqual({
      token: "first-token",
    });

    await user.type(screen.getByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Display name"), "Anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Your family" })).toBeVisible();
    expect(screen.getByText("Step 2 of 2")).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/setup")).toBe(false);
    // The server's time zone is offered.
    expect(screen.getByLabelText("Time zone")).toHaveValue("Europe/Warsaw");
    await user.type(screen.getByLabelText("Family name"), "  Kowalscy ");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "first-token",
      username: "anna",
      displayName: "Anna",
      password: "correct horse battery",
      familyName: "Kowalscy",
      timeZone: "Europe/Warsaw",
    });
    // The header shows the family's name.
    expect(within(screen.getByRole("banner")).getByText("Kowalscy")).toBeVisible();
  });

  it("leaves the family name out when none is given, and sends the time zone chosen", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let session = signedOut(true);
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => ({ ...firstAdminLink, serverTimeZone: "UTC" }),
      "POST /api/v1/setup": () => {
        session = signedInAs();
        return session;
      },
    });
    const { user } = renderApp("/setup");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Display name"), "Anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const timeZone = await screen.findByLabelText("Time zone");
    expect(timeZone).toHaveValue("UTC");
    // Back keeps what was typed.
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByLabelText("Username")).toHaveValue("anna");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await user.selectOptions(await screen.findByLabelText("Time zone"), "America/New_York");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "first-token",
      username: "anna",
      displayName: "Anna",
      password: "correct horse battery",
      timeZone: "America/New_York",
    });
    // Without a family name, the header shows the product's.
    expect(within(screen.getByRole("banner")).getByText("NotHomeAlone")).toBeVisible();
  });

  it("goes back to the account step when the server refuses the username", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(true),
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      "POST /api/v1/setup": () => problem(problemTypes.usernameTaken, 409),
    });
    const { user } = renderApp("/setup");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Display name"), "Anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Create account" }));

    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
  });

  it("asks a reset admin for a new password", async () => {
    window.history.replaceState(null, "", "/setup#reset-token");
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => ({
        purpose: "admin-reset",
        familyName: "Kowalscy",
        username: "anna",
        displayName: "Anna",
        role: "parent",
      }),
      "POST /api/v1/setup": () => {
        session = signedInAs();
        return session;
      },
    });
    const { user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeVisible();
    expect(screen.getByText(/Your admin account anna was reset on the server\./)).toBeVisible();
    expect(screen.getByText("Family: Kowalscy")).toBeVisible();
    expect(screen.queryByLabelText("Username")).toBeNull();
    expect(screen.queryByText(/^Step /)).toBeNull();

    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(await screen.findByRole("heading", { name: "Welcome to NotHomeAlone" })).toBeVisible();
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "reset-token",
      password: "correct horse battery",
    });
  });

  it("takes a link pasted while it asks for one", async () => {
    window.history.replaceState(null, "", "/setup");
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(true),
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
    });
    renderApp("/setup");
    expect(await screen.findByRole("heading", { name: "Open your set-up link" })).toBeVisible();

    window.location.hash = "#pasted-token";

    expect(await screen.findByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
    expect(window.location.hash).toBe("");
    expect(calls.find((call) => call.path === "/api/v1/setup-links/inspect")?.body).toEqual({
      token: "pasted-token",
    });
  });

  it("asks a member added beforehand only for a password, and says why one is refused", async () => {
    window.history.replaceState(null, "", "/setup#member-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/setup-links/inspect": () => ({
        purpose: "member",
        familyName: null,
        username: "ola",
        displayName: "Ola",
        role: "child",
      }),
      "POST /api/v1/setup": () =>
        problem(problemTypes.passwordRejected, 422, { reasons: ["breached"] }),
    });
    const { user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Welcome, Ola" })).toBeVisible();
    expect(screen.getByText(/Your username is ola\./)).toBeVisible();
    expect(screen.queryByLabelText("Username")).toBeNull();

    await user.type(screen.getByLabelText("Password"), "password12345");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText("This password has turned up in a data breach. Choose another."),
    ).toBeVisible();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("says when the link doesn't work", async () => {
    window.history.replaceState(null, "", "/setup#used-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/setup-links/inspect": () => problem(problemTypes.setupLinkInvalid, 400),
    });
    renderApp("/setup");

    expect(
      await screen.findByRole("heading", { name: "This set-up link doesn't work" }),
    ).toBeVisible();
  });
});

describe("the members page", () => {
  it("lists the members", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ role: "child", isAdmin: false }),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
    });
    renderApp("/members");

    const list = await screen.findByRole("list", { name: "Members" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/Anna.*Parent.*Admin/);
    expect(items[1]).toHaveTextContent(/Ola.*Child/);
    expect(items[1]).not.toHaveTextContent("Admin");
    expect(screen.queryByRole("heading", { name: "Add a member" })).toBeNull();
  });

  it("lets an admin add a Parent or a Child", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: true }),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
    });
    renderApp("/members");

    const role = await screen.findByRole("radiogroup", { name: "Role" });
    expect(within(role).getByRole("radio", { name: "Parent" })).not.toBeChecked();
    expect(within(role).getByRole("radio", { name: "Child" })).toBeChecked();
  });

  it("lets a Parent who isn't an admin add only a Child", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
      "POST /api/v1/members": () => Response.json(added, { status: 201 }),
    });
    const { user } = renderApp("/members");

    await screen.findByRole("heading", { name: "Add a member" });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("As a Parent, you add a Child.")).toBeVisible();

    await user.type(screen.getByLabelText("Username"), "kuba");
    await user.type(screen.getByLabelText("Display name"), "Kuba");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("heading", { name: "Set-up link for Kuba" })).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      username: "kuba",
      displayName: "Kuba",
      role: "child",
    });
  });

  it("asks for the password when the server wants a recent sign-in, then adds the member", async () => {
    let confirmed = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
      "POST /api/v1/session/confirm": (call) => {
        if (call.body !== null && typeof call.body === "object" && "password" in call.body) {
          if (call.body.password !== "correct horse battery") {
            return problem(problemTypes.signInFailed, 401);
          }
        }
        confirmed = true;
        return signedInAs();
      },
      "POST /api/v1/members": () =>
        confirmed
          ? Response.json(added, { status: 201 })
          : problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/members");

    await user.type(await screen.findByLabelText("Username"), "kuba");
    await user.type(screen.getByLabelText("Display name"), "Kuba");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "wrong password!");
    await user.click(within(dialog).getByRole("button", { name: "Confirm password" }));
    expect(await within(dialog).findByText("That password is wrong. Try again.")).toBeVisible();

    await user.clear(within(dialog).getByLabelText("Password"));
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm password" }));

    expect(await screen.findByRole("heading", { name: "Set-up link for Kuba" })).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      calls.filter((call) => call.path === "/api/v1/members" && call.method === "POST"),
    ).toHaveLength(2);
    expect(calls.every((call) => call.headers.get("X-NHA-Request") === "1")).toBe(true);

    expect(screen.getByRole("group", { name: "Set-up link" })).toHaveTextContent(
      added.setupLink.url,
    );
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Copied the link.")).toBeVisible();
    await expect(navigator.clipboard.readText()).resolves.toBe(added.setupLink.url);
  });

  it("fails as before when the member cancels the password", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
      "POST /api/v1/members": () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/members");

    await user.type(await screen.findByLabelText("Username"), "kuba");
    await user.type(screen.getByLabelText("Display name"), "Kuba");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm your password to add a member.",
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("fails as before when the member presses Escape", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
      "POST /api/v1/members": () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/members");

    await user.type(await screen.findByLabelText("Username"), "kuba");
    await user.type(screen.getByLabelText("Display name"), "Kuba");
    await user.click(screen.getByRole("button", { name: "Add member" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    expect(within(dialog).getByLabelText("Password")).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm your password to add a member.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
