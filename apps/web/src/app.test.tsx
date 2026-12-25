import {
  problemTypes,
  type AddedMember,
  type SetupLinkDetails,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { addToOutbox, outboxEntries } from "./api/offline/outbox.ts";
import { MEMBER_ID, tickEntry } from "./api/offline/testing.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi, type ApiRoutes } from "./test-app.tsx";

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
      customColour: null,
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
      customColour: null,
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
    customColour: null,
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

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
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

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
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
  it("leaves the logo to the app bar, as its one image, and has the card's title as its one h1", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut() });
    renderApp("/sign-in");

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "NotHomeAlone" }),
    ).toBeVisible();
    expect(screen.getAllByRole("img", { name: "NotHomeAlone" })).toHaveLength(1);
  });

  it("says an empty field's error once it loses focus after a change, and focuses the first on submit", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut() });
    const { user } = renderApp("/sign-in");

    const username = await screen.findByLabelText("Username");
    await user.click(username);
    await user.tab();
    // Untouched, leaving it says nothing yet.
    expect(screen.queryByText("Enter your username.")).toBeNull();

    await user.type(username, "a");
    await user.clear(username);
    await user.tab();
    expect(screen.getByText("Enter your username.")).toBeVisible();
    expect(screen.queryByText("Enter your password.")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your password.")).toBeVisible();
    expect(username).toHaveFocus();
  });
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
    // The family's pages are in the navigation; the menu holds the member's own.
    expect(screen.queryByRole("menuitem", { name: "Members" })).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(screen.queryByRole("button", { name: /^Account: / })).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  it("asks before signing out while shopping list changes wait, then clears them", async () => {
    let session = signedInAs({ displayName: "Anna" });
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "DELETE /api/v1/session": () => {
        session = signedOut();
        return session;
      },
      // The server is down, so the changes stay in the outbox.
      [`PUT /api/v1/shopping-list/items/${itemId}/bought`]: () =>
        problem(problemTypes.serviceUnavailable, 503),
    });
    await addToOutbox(tickEntry(itemId));
    await addToOutbox(tickEntry(itemId, "untick"));
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign out?" });
    expect(dialog).toHaveTextContent(
      "2 changes to the shopping list haven't been sent yet and will be lost.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Stay signed in" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    expect(await outboxEntries(MEMBER_ID)).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Account: Anna" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Sign out?" })).getByRole("button", {
        name: "Sign out",
      }),
    );

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    await waitFor(async () => {
      expect(await outboxEntries(MEMBER_ID)).toEqual([]);
    });
  });
});

const itemId = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

async function enterCode(user: UserEvent, code: string) {
  await user.click(screen.getByRole("textbox", { name: "Digit 1 of 6" }));
  await user.keyboard(code);
}

async function fillAccountStep(user: UserEvent) {
  await user.type(await screen.findByLabelText("Username"), "anna");
  await user.type(screen.getByLabelText("Display name"), "Anna");
  await user.type(screen.getByLabelText("Password"), "correct horse battery");
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

async function addAuthenticator(user: UserEvent) {
  expect(await screen.findByRole("heading", { name: "Add an authenticator app" })).toBeVisible();
  await enterCode(user, "123456");
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

describe("the set-up page", () => {
  const firstAdminLink: SetupLinkDetails = {
    purpose: "first-admin",
    familyName: null,
    serverTimeZone: "Europe/Warsaw",
  };
  const resetLink: SetupLinkDetails = {
    purpose: "admin-reset",
    familyName: "Kowalscy",
    username: "anna",
    displayName: "Anna",
    role: "parent",
  };

  const enrolment: TotpEnrolment = {
    enrolmentToken: "started-enrolment",
    qrCode: "data:image/svg+xml;base64,PHN2Zy8+",
    setupKey: "JBSWY3DPEHPK3PXP",
    otpauthUri: "otpauth://totp/NotHomeAlone:ola?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
    expiresAt: "2026-12-12T10:15:00.000Z",
  };
  const recoveryCodes = Array.from({ length: 10 }, (_, index) => `code${String(index)}-abcde`);

  /** The set-up's authenticator app: started, and its first code checked. */
  const authenticatorRoutes: ApiRoutes = {
    "POST /api/v1/setup/second-factor/start": () => enrolment,
    "POST /api/v1/setup/second-factor/check": () => ({ enrolmentToken: "checked-enrolment" }),
  };

  it("takes the token off the address and sets up the first admin, their app, then the family", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let session = signedOut(true);
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      ...authenticatorRoutes,
      "POST /api/v1/setup": () => {
        session = signedInAs({}, { name: "Kowalscy", timeZone: "Europe/Warsaw" });
        return { ...session, recoveryCodes };
      },
    });
    const { router, user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
    expect(screen.getByText("Step 1 of 3 · Your account")).toBeVisible();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/setup");
    expect(calls.find((call) => call.path === "/api/v1/setup-links/inspect")?.body).toEqual({
      token: "first-token",
    });
    // The authenticator app's 15 minutes start only once the member reaches it.
    expect(calls.some((call) => call.path === "/api/v1/setup/second-factor/start")).toBe(false);

    await fillAccountStep(user);

    expect(await screen.findByRole("heading", { name: "Add an authenticator app" })).toBeVisible();
    expect(screen.getByText("Step 2 of 3 · Your second step")).toBeVisible();
    expect(
      await screen.findByRole("img", { name: "QR code for your authenticator app" }),
    ).toHaveAttribute("src", enrolment.qrCode);
    expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
    expect(screen.getByRole("group", { name: "Code from the app" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Enter the 6 digits the app shows.")).toBeVisible();
    await enterCode(user, "123456");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Your family" })).toBeVisible();
    expect(screen.getByText("Step 3 of 3 · Your family")).toBeVisible();
    expect(calls.find((call) => call.path === "/api/v1/setup/second-factor/check")?.body).toEqual({
      token: "first-token",
      enrolmentToken: "started-enrolment",
      code: "123456",
    });
    expect(calls.some((call) => call.path === "/api/v1/setup")).toBe(false);
    // The server's time zone is offered.
    expect(screen.getByLabelText("Time zone")).toHaveValue("Europe/Warsaw");
    await user.type(screen.getByLabelText(/^Family name\s*\(optional\)$/), "  Kowalscy ");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Recovery codes" })).toBeVisible();
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "first-token",
      username: "anna",
      displayName: "Anna",
      password: "correct horse battery",
      familyName: "Kowalscy",
      timeZone: "Europe/Warsaw",
      secondFactor: { enrolmentToken: "checked-enrolment", code: "123456" },
    });
    const list = screen.getByRole("list", { name: "Your recovery codes" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(recoveryCodes);
    // The member goes on only once they say they saved the codes.
    const goOn = screen.getByRole("button", { name: "Continue" });
    expect(goOn).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "I saved my recovery codes" }));
    expect(goOn).toBeEnabled();
    await user.click(goOn);

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    // The header shows the family's name.
    expect(within(screen.getByRole("banner")).getByText("Kowalscy")).toBeVisible();
  });

  it("in demo mode, sets up the first admin with no second step, under the demo banner", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let session = signedOut(true);
    const calls = stubApi({
      "GET /api/v1/instance": () => ({ defaultLanguage: "en", demoMode: true }),
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      "POST /api/v1/setup": () => {
        session = signedInAs({}, { name: "Demo", timeZone: "Europe/Warsaw" });
        return { ...session, recoveryCodes: null };
      },
    });
    const { router, user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
    expect(screen.getByText(/^Demo: this server is for trying out the app/)).toBeVisible();
    expect(screen.getByText(/Next, you name your family and check its time zone\.$/)).toBeVisible();
    expect(screen.getByText("Step 1 of 2 · Your account")).toBeVisible();
    await fillAccountStep(user);

    expect(await screen.findByRole("heading", { name: "Your family" })).toBeVisible();
    expect(screen.getByText("Step 2 of 2 · Your family")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(calls.some((call) => call.path.startsWith("/api/v1/setup/second-factor"))).toBe(false);
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "first-token",
      username: "anna",
      displayName: "Anna",
      password: "correct horse battery",
      timeZone: "Europe/Warsaw",
    });
    expect(screen.getByText(/^Demo: this server is for trying out the app/)).toBeVisible();
  });

  it("copies and downloads the recovery codes", async () => {
    window.history.replaceState(null, "", "/setup#reset-token");
    // jsdom has no object URLs.
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:codes");
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = createObjectURL;
        static override revokeObjectURL = vi.fn<(url: string) => void>();
      },
    );
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/setup-links/inspect": () => resetLink,
      ...authenticatorRoutes,
      "POST /api/v1/setup": () => ({ ...signedInAs(), recoveryCodes }),
    });
    const { user } = renderApp("/setup");

    await user.type(await screen.findByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Add an authenticator app" });
    await enterCode(user, "123456");
    await user.click(screen.getByRole("button", { name: "Set password" }));
    expect(await screen.findByRole("heading", { name: "Recovery codes" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Copy codes" }));
    expect(await navigator.clipboard.readText()).toBe(recoveryCodes.join("\n"));
    await user.click(screen.getByRole("button", { name: "Download as text file" }));
    expect(clicked).toHaveBeenCalledOnce();
    const text = await createObjectURL.mock.calls[0]?.[0].text();
    expect(text).toContain(recoveryCodes.join("\n"));
    clicked.mockRestore();
  });

  it("says when the authenticator app's code is wrong, and stays on its step", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(true),
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      ...authenticatorRoutes,
      "POST /api/v1/setup/second-factor/check": () =>
        problem(problemTypes.secondFactorFailed, 422, { reasons: ["wrong-code"] }),
    });
    const { user } = renderApp("/setup");

    await fillAccountStep(user);
    await addAuthenticator(user);

    expect(
      await screen.findByText(
        "That code is wrong. Check that the app's time is right and enter the code it shows now.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Add an authenticator app" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Digit 1 of 6" })).toHaveValue("");
    expect(calls.some((call) => call.path === "/api/v1/setup")).toBe(false);
  });

  it("leaves the family name out when none is given, and sends the time zone chosen", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let session = signedOut(true);
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => ({ ...firstAdminLink, serverTimeZone: "UTC" }),
      ...authenticatorRoutes,
      "POST /api/v1/setup": () => {
        session = signedInAs();
        return { ...session, recoveryCodes };
      },
    });
    const { user } = renderApp("/setup");

    await fillAccountStep(user);
    await addAuthenticator(user);

    const timeZone = await screen.findByLabelText("Time zone");
    expect(timeZone).toHaveValue("UTC");
    // Back keeps what was typed, and the code already checked.
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByLabelText("Username")).toHaveValue("anna");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Continue" }));

    await user.selectOptions(await screen.findByLabelText("Time zone"), "America/New_York");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Recovery codes" })).toBeVisible();
    expect(calls.filter((call) => call.path === "/api/v1/setup/second-factor/check")).toHaveLength(
      1,
    );
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "first-token",
      username: "anna",
      displayName: "Anna",
      password: "correct horse battery",
      timeZone: "America/New_York",
      secondFactor: { enrolmentToken: "checked-enrolment", code: "123456" },
    });
    await user.click(screen.getByRole("checkbox", { name: "I saved my recovery codes" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    // Without a family name, the header shows the full logo.
    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(
      within(screen.getByRole("banner")).getByRole("img", { name: "NotHomeAlone" }),
    ).toBeVisible();
  });

  it("goes back to the account step when the server refuses the username", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(true),
      "POST /api/v1/setup-links/inspect": () => firstAdminLink,
      ...authenticatorRoutes,
      "POST /api/v1/setup": () => problem(problemTypes.usernameTaken, 409),
    });
    const { user } = renderApp("/setup");

    await fillAccountStep(user);
    await addAuthenticator(user);
    await user.click(await screen.findByRole("button", { name: "Create account" }));

    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Set up NotHomeAlone" })).toBeVisible();
  });

  it("asks a reset admin for a new password and an authenticator app", async () => {
    window.history.replaceState(null, "", "/setup#reset-token");
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => resetLink,
      ...authenticatorRoutes,
      "POST /api/v1/setup": () => {
        session = signedInAs();
        return { ...session, recoveryCodes };
      },
    });
    const { user } = renderApp("/setup");

    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeVisible();
    expect(screen.getByText(/Your admin account anna was reset on the server\./)).toBeVisible();
    expect(screen.getByText("Kowalscy")).toBeVisible();
    expect(screen.queryByLabelText("Username")).toBeNull();
    expect(screen.getByText("Step 1 of 2 · Your password")).toBeVisible();

    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Add an authenticator app" })).toBeVisible();
    await enterCode(user, "654321");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(await screen.findByRole("heading", { name: "Recovery codes" })).toBeVisible();
    expect(calls.find((call) => call.path === "/api/v1/setup")?.body).toEqual({
      token: "reset-token",
      password: "correct horse battery",
      secondFactor: { enrolmentToken: "checked-enrolment", code: "654321" },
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
    expect(screen.queryByRole("button", { name: "Add member" })).toBeNull();
  });

  it("lets an admin add a Parent or a Child", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: true }),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
    });
    const { user } = renderApp("/members");

    const dialog = await openAddMember(user);
    const role = within(dialog).getByRole("radiogroup", { name: "Role" });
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

    const dialog = await openAddMember(user);
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(
      within(dialog).getByText(
        "As a Parent, you add a Child. They set a password with a set-up link.",
      ),
    ).toBeVisible();

    await addKuba(user, dialog);

    expect(await screen.findByRole("dialog", { name: "Set-up link for Kuba" })).toBeVisible();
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

    await addKuba(user, await openAddMember(user));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    expect(within(dialog).getByLabelText("Password")).toHaveFocus();
    // An empty password asks nothing of the server, and says why under the field.
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(within(dialog).getByText("Enter your password.")).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/session/confirm")).toBe(false);

    await user.type(within(dialog).getByLabelText("Password"), "wrong password!");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));
    expect(await within(dialog).findByText("That password is wrong. Try again.")).toBeVisible();

    await user.clear(within(dialog).getByLabelText("Password"));
    // The verdict was on the password as it was.
    expect(within(dialog).queryByText("That password is wrong. Try again.")).toBeNull();
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    const linkDialog = await screen.findByRole("dialog", { name: "Set-up link for Kuba" });
    expect(screen.queryByRole("dialog", { name: "Confirm your password" })).toBeNull();
    expect(
      calls.filter((call) => call.path === "/api/v1/members" && call.method === "POST"),
    ).toHaveLength(2);
    expect(calls.every((call) => call.headers.get("X-NHA-Request") === "1")).toBe(true);

    expect(linkDialog).toHaveTextContent(added.setupLink.url);
    await user.click(within(linkDialog).getByRole("button", { name: "Copy link" }));
    expect(await within(linkDialog).findByRole("button", { name: "Copied" })).toBeVisible();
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

    await addKuba(user, await openAddMember(user));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm your password to add a member.",
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Confirm your password" })).toBeNull();
    });
    expect(screen.getByRole("dialog", { name: "Add a member" })).toBeVisible();
  });

  it("fails as before when the member presses Escape", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/members": () => members,
      "GET /api/v1/invitations": () => ({ invitations: [] }),
      "POST /api/v1/members": () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/members");

    await addKuba(user, await openAddMember(user));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    expect(within(dialog).getByLabelText("Password")).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm your password to add a member.",
    );
    expect(screen.queryByRole("dialog", { name: "Confirm your password" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Add a member" })).toBeVisible();
  });
});

/** Opens the Add member dialog from the page header. */
async function openAddMember(user: UserEvent): Promise<HTMLElement> {
  await user.click(await screen.findByRole("button", { name: "Add member" }));
  return screen.findByRole("dialog", { name: "Add a member" });
}

/** Fills in Kuba's account in the Add member dialog and sends it. */
async function addKuba(user: UserEvent, dialog: HTMLElement): Promise<void> {
  await user.type(within(dialog).getByLabelText("Username"), "kuba");
  await user.type(within(dialog).getByLabelText("Display name"), "Kuba");
  await user.click(within(dialog).getByRole("button", { name: "Add member" }));
}
