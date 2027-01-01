import {
  problemTypes,
  type SecondFactor,
  type SetupLinkDetails,
  type SignInMethods,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi, type ApiCall } from "./test-app.tsx";

/** The browser's WebAuthn, as each test sets it up. */
const webAuthn = vi.hoisted(() => ({
  supported: true,
  autofill: false,
  startRegistration: vi.fn<(options: unknown) => Promise<unknown>>(),
  startAuthentication: vi.fn<(options: unknown) => Promise<unknown>>(),
  cancelCeremony: vi.fn<() => void>(),
}));

vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => webAuthn.supported,
  browserSupportsWebAuthnAutofill: () => Promise.resolve(webAuthn.autofill),
  startRegistration: webAuthn.startRegistration,
  startAuthentication: webAuthn.startAuthentication,
  WebAuthnAbortService: { cancelCeremony: webAuthn.cancelCeremony },
}));

beforeEach(() => {
  webAuthn.supported = true;
  webAuthn.autofill = false;
  webAuthn.startRegistration.mockResolvedValue(registration);
  webAuthn.startAuthentication.mockResolvedValue(assertion);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

const requestOptions = { options: { challenge: "c2lnbi1pbg", rpId: "localhost" } };
const creationOptions = {
  options: {
    challenge: "bWFrZQ",
    rp: { id: "localhost", name: "NotHomeAlone" },
    user: { id: "dXNlcg", name: "anna", displayName: "Anna" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  },
};

const assertion = {
  id: "Y3JlZA",
  rawId: "Y3JlZA",
  type: "public-key",
  response: { clientDataJSON: "Y2Q", authenticatorData: "YWQ", signature: "c2ln" },
  clientExtensionResults: {},
};

const registration = {
  id: "bmV3",
  rawId: "bmV3",
  type: "public-key",
  response: { clientDataJSON: "Y2Q", attestationObject: "YW8" },
  clientExtensionResults: {},
};

const ignore = () => undefined;

/** The member closed the browser's passkey prompt. */
const cancelled = () =>
  Object.assign(new Error("The operation was cancelled."), { name: "NotAllowedError" });

const bodiesTo = (calls: readonly ApiCall[], path: string) =>
  calls.filter((call) => call.path === path).map((call) => call.body);

const laptop: SecondFactor = {
  id: "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  kind: "passkey",
  name: "Laptop",
  createdAt: "2026-12-01T08:00:00.000Z",
  lastUsedAt: null,
};

const phone: SecondFactor = {
  id: "6b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e",
  kind: "passkey",
  name: "Phone",
  createdAt: "2026-12-02T08:00:00.000Z",
  lastUsedAt: "2026-12-12T09:00:00.000Z",
};

const recoveryCodes = Array.from({ length: 10 }, (_, index) => `fresh${String(index)}-abcde`);

async function savedAnd(user: UserEvent, done: string) {
  const button = screen.getByRole("button", { name: done });
  expect(button).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: "I saved my recovery codes" }));
  await user.click(button);
}

describe("signing in with a passkey", () => {
  it("needs no username, sends the shared device, and says nothing when cancelled", async () => {
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session/passkey/options": () => requestOptions,
      "POST /api/v1/session/passkey": () => {
        session = signedInAs();
        return session;
      },
    });
    webAuthn.startAuthentication.mockRejectedValueOnce(cancelled());
    const { router, user } = renderApp("/sign-in?next=%2Fmembers");

    const button = await screen.findByRole("button", { name: "Sign in with a passkey" });
    await user.click(screen.getByRole("checkbox", { name: "This is a shared device" }));
    await user.click(button);
    await vi.waitFor(() => {
      expect(webAuthn.startAuthentication).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(bodiesTo(calls, "/api/v1/session/passkey")).toEqual([]);

    await user.click(button);
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/members");
    });
    expect(webAuthn.startAuthentication).toHaveBeenLastCalledWith({
      optionsJSON: requestOptions.options,
      useBrowserAutofill: false,
    });
    expect(bodiesTo(calls, "/api/v1/session/passkey")).toEqual([
      { response: assertion, sharedDevice: true },
    ]);
  });

  it("says when the server refuses the passkey", async () => {
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/session/passkey/options": () => requestOptions,
      "POST /api/v1/session/passkey": () => problem(problemTypes.signInFailed, 401),
    });
    const { user } = renderApp("/sign-in");

    await user.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect(
      await screen.findByText(
        "That passkey didn't sign you in. Try another, or sign in with your username and password.",
      ),
    ).toBeVisible();
  });

  it("offers the passkeys in the username field's autofill, and signs in with the one picked", async () => {
    webAuthn.autofill = true;
    let pick: (answer: unknown) => void = ignore;
    webAuthn.startAuthentication.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          pick = resolve;
        }),
    );
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session/passkey/options": () => requestOptions,
      "POST /api/v1/session/passkey": () => {
        session = signedInAs();
        return session;
      },
    });
    const { router } = renderApp("/sign-in?next=%2Fmembers");

    await vi.waitFor(() => {
      expect(screen.getByLabelText("Username")).toHaveAttribute(
        "autocomplete",
        "username webauthn",
      );
    });
    await vi.waitFor(() => {
      expect(webAuthn.startAuthentication).toHaveBeenCalledWith({
        optionsJSON: requestOptions.options,
        useBrowserAutofill: true,
      });
    });
    pick(assertion);

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/members");
    });
    expect(bodiesTo(calls, "/api/v1/session/passkey")).toEqual([
      { response: assertion, sharedDevice: false },
    ]);
    // Leaving the page ends the offer.
    expect(webAuthn.cancelCeremony).toHaveBeenCalled();
  });

  it("finishes the second step with a passkey", async () => {
    let session = signedOut(false, {
      methods: ["totp", "passkey", "recovery-code"],
      expiresAt: "2026-12-12T10:05:00.000Z",
    });
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/session/second-factor/passkey/options": () => requestOptions,
      "POST /api/v1/session/second-factor": () => {
        session = signedInAs();
        return session;
      },
    });
    const { router, user } = renderApp("/sign-in?next=%2Fmembers");

    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Use a passkey" }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/members");
    });
    expect(bodiesTo(calls, "/api/v1/session/second-factor")).toEqual([
      { method: "passkey", response: assertion },
    ]);
  });

  it("starts the second step with the passkey of a member without an app", async () => {
    stubApi({
      "GET /api/v1/session": () =>
        signedOut(false, {
          methods: ["passkey", "recovery-code"],
          expiresAt: "2026-12-12T10:05:00.000Z",
        }),
      "POST /api/v1/session/second-factor/passkey/options": () => requestOptions,
      "POST /api/v1/session/second-factor": () =>
        problem(problemTypes.secondFactorFailed, 401, { reasons: ["wrong-code"] }),
    });
    const { user } = renderApp("/sign-in");

    expect(await screen.findByRole("heading", { name: "Confirm it's you" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Use your authenticator app" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Use a passkey" }));
    expect(
      await screen.findByText("That passkey wasn't accepted. Try again, or use another way."),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Use a recovery code" }));
    expect(screen.getByLabelText("Recovery code")).toBeVisible();
  });
});

describe("a browser without passkeys", () => {
  it("says so on the sign-in page and in Account › Sign-in methods", async () => {
    webAuthn.supported = false;
    stubApi({ "GET /api/v1/session": () => signedOut() });
    renderApp("/sign-in");

    const button = await screen.findByRole("button", { name: "Sign in with a passkey" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("This browser can't use passkeys.");
  });

  it("can't add a passkey, but keeps the ones the member has", async () => {
    webAuthn.supported = false;
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      "GET /api/v1/account/sign-in-methods": () => withPasskeys([laptop]),
    });
    renderApp("/account/sign-in-methods");

    expect(
      await screen.findByText(
        "This browser can't use passkeys, so you can't add one here. You can still rename or remove the ones you have.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add passkey" })).toBeNull();
    expect(screen.getByRole("button", { name: "Rename Laptop" })).toBeEnabled();
  });

  it("leaves only the password when setting up", async () => {
    webAuthn.supported = false;
    window.history.replaceState(null, "", "/setup#member-token");
    stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/setup-links/inspect": () => memberLink,
    });
    renderApp("/setup");

    const passkey = await screen.findByRole("radio", { name: "Set a passkey" });
    expect(passkey).toBeDisabled();
    expect(screen.getByText("This browser can't use passkeys.")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Set a password" })).toBeChecked();
  });
});

/** A member's ways of signing in: a password if asked, then the passkeys given. */
function withPasskeys(
  passkeys: readonly SecondFactor[],
  { password = true, admin = false } = {},
): SignInMethods {
  return {
    methods: [
      ...(password ? [{ kind: "password" as const }] : []),
      ...passkeys.map((passkey) => ({ kind: "passkey" as const, passkey })),
    ],
    secondFactors: [],
    recoveryCodesLeft: admin && passkeys.length > 0 ? 10 : 0,
    secondFactorRequired: admin,
    secondStepRequired: admin && passkeys.length > 0,
  };
}

const methodsUrl = "/api/v1/account/sign-in-methods";

describe("Account › Sign-in methods › Passkeys", () => {
  it("adds a passkey under its name, with an admin's first recovery codes", async () => {
    let methods = withPasskeys([], { admin: true });
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ secondFactorEnrolmentRequired: true }),
      [`GET ${methodsUrl}`]: () => methods,
      "POST /api/v1/account/passkeys/options": () => creationOptions,
      "POST /api/v1/account/passkeys": () => {
        methods = withPasskeys([laptop], { admin: true });
        return Response.json({ secondFactor: laptop, recoveryCodes }, { status: 201 });
      },
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Add passkey" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a passkey" });
    const name = within(dialog).getByLabelText("Name");
    expect(name).toHaveValue("Passkey");
    await user.clear(name);
    await user.type(name, "Laptop");
    await user.click(within(dialog).getByRole("button", { name: "Create passkey" }));

    // An admin's first passkey goes straight on to their recovery codes.
    const codes = await screen.findByRole("dialog", { name: "Save your recovery codes" });
    const list = within(codes).getByRole("list", { name: "Your recovery codes" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(10);
    expect(webAuthn.startRegistration).toHaveBeenCalledWith({
      optionsJSON: creationOptions.options,
    });
    expect(bodiesTo(calls, "/api/v1/account/passkeys")).toEqual([
      { response: registration, name: "Laptop" },
    ]);
    await savedAnd(user, "Done");

    const passkeys = screen.getByRole("list", { name: "Passkeys" });
    expect(within(passkeys).getByText("Laptop")).toBeVisible();
    expect(await screen.findByText("10 of 10 left")).toBeVisible();
  });

  it("keeps the form when the member cancels the browser's prompt, and says why it failed", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop]),
      "POST /api/v1/account/passkeys/options": () => creationOptions,
      "POST /api/v1/account/passkeys": () =>
        problem(problemTypes.passkeyFailed, 422, { reasons: ["already-added"] }),
    });
    webAuthn.startRegistration.mockRejectedValueOnce(cancelled());
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Add passkey" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a passkey" });
    await user.click(within(dialog).getByRole("button", { name: "Create passkey" }));
    await vi.waitFor(() => {
      expect(webAuthn.startRegistration).toHaveBeenCalledTimes(1);
    });
    expect(await within(dialog).findByRole("button", { name: "Create passkey" })).toBeEnabled();
    expect(within(dialog).getByLabelText("Name")).toBeVisible();
    expect(bodiesTo(calls, "/api/v1/account/passkeys")).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Create passkey" }));
    expect(
      await within(dialog).findByText("That passkey is already added to your account."),
    ).toBeVisible();
  });

  it("says it waits for the device while the browser's prompt is open", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop]),
      "POST /api/v1/account/passkeys/options": () => creationOptions,
    });
    webAuthn.startRegistration.mockReturnValueOnce(new Promise(ignore));
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Add passkey" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a passkey" });
    await user.click(within(dialog).getByRole("button", { name: "Create passkey" }));

    expect(
      await within(dialog).findByRole("button", { name: "Waiting for your device…" }),
    ).toBeDisabled();
    expect(within(dialog).getByLabelText("Name")).toBeDisabled();
  });

  it("renames a passkey once the member confirms it's them with a passkey", async () => {
    let confirmed = false;
    let methods = withPasskeys([laptop, phone], { password: false });
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => methods,
      "POST /api/v1/session/confirm/passkey/options": () => requestOptions,
      "POST /api/v1/session/confirm/passkey": () => {
        confirmed = true;
        return signedInAs({ isAdmin: false });
      },
      [`PATCH /api/v1/account/second-factors/${laptop.id}`]: () => {
        if (!confirmed) return problem(problemTypes.recentSignInRequired, 403);
        const renamed = { ...laptop, name: "Work laptop" };
        methods = withPasskeys([renamed, phone], { password: false });
        return renamed;
      },
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Rename Laptop" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename the passkey" });
    const name = within(dialog).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Work laptop");
    await user.click(within(dialog).getByRole("button", { name: "Save name" }));

    // No password: the passkey confirms it's them.
    const confirm = await screen.findByRole("dialog", { name: "Confirm it's you" });
    expect(within(confirm).queryByLabelText("Password")).toBeNull();
    await user.click(within(confirm).getByRole("button", { name: "Use a passkey" }));

    const passkeys = screen.getByRole("list", { name: "Passkeys" });
    expect(await within(passkeys).findByText("Work laptop")).toBeVisible();
    expect(bodiesTo(calls, `/api/v1/account/second-factors/${laptop.id}`)).toEqual([
      { name: "Work laptop" },
      { name: "Work laptop" },
    ]);
    expect(bodiesTo(calls, "/api/v1/session/confirm/passkey")).toEqual([{ response: assertion }]);
  });

  it("removes a passkey once confirmed", async () => {
    let methods = withPasskeys([laptop, phone]);
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => methods,
      [`DELETE /api/v1/account/second-factors/${phone.id}`]: () => {
        methods = withPasskeys([laptop]);
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Remove Phone" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Phone?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    await vi.waitFor(() => {
      expect(screen.queryByText("Phone")).toBeNull();
    });
    expect(screen.getByRole("list", { name: "Passkeys" })).toHaveTextContent("Laptop");
  });

  it("says why the server kept the member's last way of signing in", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      // The password was removed elsewhere since the page loaded.
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop]),
      [`DELETE /api/v1/account/second-factors/${laptop.id}`]: () =>
        problem(problemTypes.lastSignInMethod, 409),
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Remove Laptop" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Laptop?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText(
        "This passkey is your only way of signing in, so it can't be removed. Set a password or add another passkey first.",
      ),
    ).toBeVisible();
  });

  it("keeps an admin's last second factor, and says why the server refused one", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop, phone], { admin: true }),
      [`DELETE /api/v1/account/second-factors/${laptop.id}`]: () =>
        problem(problemTypes.lastSecondFactor, 409),
    });
    const { user } = renderApp("/account/sign-in-methods");

    await user.click(await screen.findByRole("button", { name: "Remove Laptop" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Laptop?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText(
        "As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one.",
      ),
    ).toBeVisible();
  });

  it("disables removing an admin's only passkey, saying why", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop], { admin: true }),
    });
    renderApp("/account/sign-in-methods");

    const remove = await screen.findByRole("button", { name: "Remove Laptop" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(
      "As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one.",
    );
  });

  it("explains that a passkey alone brings no recovery codes", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${methodsUrl}`]: () => withPasskeys([laptop]),
    });
    renderApp("/account/sign-in-methods");

    expect(
      await screen.findByText(
        "Recovery codes exist only while signing in asks for a second step: when you're an admin, or have an authenticator app. A passkey alone brings none.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create new codes" })).toBeNull();
  });
});

/** An admin whose only passkey came before their admin mark, so has no recovery codes yet. */
const needsCodes = () =>
  signedInAs({ secondFactorEnrolmentRequired: true, recoveryCodesRequired: true });

describe("an admin whose passkey came before their admin mark", () => {
  it("saves their recovery codes from an admin's page, then acts as an admin", async () => {
    let session = needsCodes();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/account/recovery-codes": () => {
        session = signedInAs();
        return { recoveryCodes };
      },
    });
    const { user } = renderApp("/settings/family");

    expect(
      await screen.findByRole("heading", { name: "Save your recovery codes", level: 1 }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add a passkey or app" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save your recovery codes" }));

    const list = await screen.findByRole("list", { name: "Your recovery codes" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(recoveryCodes);
    // Still shown until the member says they saved them, though the server counts them now.
    expect(calls.filter((call) => call.path === "/api/v1/session")).toHaveLength(1);
    await savedAnd(user, "Done");

    await vi.waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Save your recovery codes" })).toBeNull();
    });
    expect(calls.filter((call) => call.path === "/api/v1/session").length).toBeGreaterThan(1);
  });

  it("sees a banner that leads to saving them", async () => {
    stubApi({
      "GET /api/v1/session": needsCodes,
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${methodsUrl}`]: () => ({
        ...withPasskeys([laptop], { admin: true }),
        recoveryCodesLeft: 0,
      }),
    });
    const { user } = renderApp("/");

    expect(
      await screen.findByText(
        "As an admin, you need recovery codes for when your passkey is out of reach. Until you save them, you act as a Parent.",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Save your recovery codes" }));

    expect(await screen.findByRole("button", { name: "Save your recovery codes" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create new codes" })).toBeNull();
  });
});

const memberLink: SetupLinkDetails = {
  purpose: "member",
  familyName: null,
  username: "ola",
  displayName: "Ola",
  role: "child",
};

describe("setting up with a passkey", () => {
  it("sets a member's passkey instead of a password", async () => {
    window.history.replaceState(null, "", "/setup#member-token");
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/setup-links/inspect": () => memberLink,
      "POST /api/v1/setup/passkey/options": () => creationOptions,
      "POST /api/v1/setup": () => {
        session = signedInAs({ username: "ola", displayName: "Ola", isAdmin: false });
        return { ...session, recoveryCodes: null };
      },
    });
    const { router, user } = renderApp("/setup");

    await user.click(await screen.findByRole("radio", { name: "Set a passkey" }));
    expect(screen.queryByLabelText("Password")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Set passkey" }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(bodiesTo(calls, "/api/v1/setup/passkey/options")).toEqual([{ token: "member-token" }]);
    expect(bodiesTo(calls, "/api/v1/setup")).toEqual([
      { token: "member-token", passkey: { response: registration } },
    ]);
  });

  it("adds a reset admin's passkey as their second factor, and shows their recovery codes", async () => {
    window.history.replaceState(null, "", "/setup#reset-token");
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(),
      "POST /api/v1/setup-links/inspect": () => ({
        purpose: "admin-reset",
        familyName: null,
        username: "anna",
        displayName: "Anna",
        role: "parent",
      }),
      "POST /api/v1/setup/second-factor/start": () => ({
        enrolmentToken: "started-enrolment",
        qrCode: "data:image/svg+xml;base64,PHN2Zy8+",
        setupKey: "JBSWY3DPEHPK3PXP",
        otpauthUri: "otpauth://totp/NotHomeAlone:ola?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
        expiresAt: "2026-12-12T10:15:00.000Z",
      }),
      "POST /api/v1/setup/passkey/options": () => creationOptions,
      "POST /api/v1/setup": () => ({ ...signedInAs(), recoveryCodes }),
    });
    const { user } = renderApp("/setup");

    await user.type(await screen.findByLabelText("Password"), "blue kite over the river");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Add an authenticator app" })).toBeVisible();
    const choice = screen.getByRole("radiogroup", { name: "Your second step" });
    await user.click(within(choice).getByRole("radio", { name: "Passkey" }));
    expect(screen.getByRole("heading", { name: "Add a passkey" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(await screen.findByRole("list", { name: "Your recovery codes" })).toBeVisible();
    expect(bodiesTo(calls, "/api/v1/setup/passkey/options")).toEqual([{ token: "reset-token" }]);
    expect(bodiesTo(calls, "/api/v1/setup")).toEqual([
      {
        token: "reset-token",
        password: "blue kite over the river",
        secondFactor: { passkey: { response: registration } },
      },
    ]);
  });

  it("makes the first admin's passkey again once their username changes", async () => {
    window.history.replaceState(null, "", "/setup#first-token");
    let attempts = 0;
    const calls = stubApi({
      "GET /api/v1/session": () => signedOut(true),
      "POST /api/v1/setup-links/inspect": () => ({
        purpose: "first-admin",
        familyName: null,
        serverTimeZone: "Europe/Warsaw",
      }),
      "POST /api/v1/setup/second-factor/start": () => ({
        enrolmentToken: "started-enrolment",
        qrCode: "data:image/svg+xml;base64,PHN2Zy8+",
        setupKey: "JBSWY3DPEHPK3PXP",
        otpauthUri: "otpauth://totp/NotHomeAlone:anna?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
        expiresAt: "2026-12-12T10:15:00.000Z",
      }),
      "POST /api/v1/setup/passkey/options": () => creationOptions,
      "POST /api/v1/setup": () => {
        attempts += 1;
        return attempts === 1
          ? problem(problemTypes.usernameTaken, 409)
          : { ...signedInAs(), recoveryCodes };
      },
    });
    const { user } = renderApp("/setup");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Display name"), "Anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const choice = await screen.findByRole("radiogroup", { name: "Your second step" });
    await user.click(within(choice).getByRole("radio", { name: "Passkey" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Create account" }));
    // The taken username sends them back to the account step, where they change it.
    expect(await screen.findByText("That username is taken. Choose another.")).toBeVisible();
    await user.type(screen.getByLabelText("Username"), "2");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("list", { name: "Your recovery codes" })).toBeVisible();
    expect(bodiesTo(calls, "/api/v1/setup/passkey/options")).toEqual([
      { token: "first-token", username: "anna", displayName: "Anna" },
      { token: "first-token", username: "anna2", displayName: "Anna" },
    ]);
  });

  it("joins with a passkey instead of a password", async () => {
    window.history.replaceState(null, "", "/join#invite-token");
    let session = signedOut();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      "POST /api/v1/invitations/inspect": () => ({ role: "child", familyName: null }),
      "POST /api/v1/invitations/accept/passkey/options": () => creationOptions,
      "POST /api/v1/invitations/accept": () => {
        session = signedInAs({ username: "ola", displayName: "Ola", isAdmin: false });
        return session;
      },
    });
    const { router, user } = renderApp("/join");

    await user.type(await screen.findByLabelText("Username"), "ola");
    await user.type(screen.getByLabelText("Display name"), "Ola");
    await user.click(screen.getByRole("radio", { name: "Set a passkey" }));
    await user.click(screen.getByRole("button", { name: "Join" }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    const joining = { token: "invite-token", username: "ola", displayName: "Ola" };
    expect(bodiesTo(calls, "/api/v1/invitations/accept/passkey/options")).toEqual([joining]);
    expect(bodiesTo(calls, "/api/v1/invitations/accept")).toEqual([
      { ...joining, passkey: { response: registration } },
    ]);
  });
});

describe("the audit log's passkey events", () => {
  const annaId = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
  /** An entry of Anna's own, as the server answers it. */
  const entry = (id: string, type: string, details: object) => ({
    id,
    at: "2026-12-10T18:00:00.000Z",
    type,
    actor: { kind: "member", memberId: annaId },
    targetMemberId: annaId,
    outcome: "succeeded",
    ip: null,
    userAgent: null,
    details,
  });

  it("names them and says what was done with a passkey", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/account/sign-ins": () => ({
        entries: [
          entry("e1", "sign-in.succeeded", {
            sessionId: "s",
            sharedDevice: false,
            method: "passkey",
          }),
          entry("e2", "second-factor.added", { secondFactorId: laptop.id, kind: "passkey" }),
          entry("e3", "passkey.renamed", { secondFactorId: laptop.id }),
          entry("e4", "sign-in.confirmed", { method: "passkey" }),
          entry("e5", "member.admin-unmarked", { recoveryCodesDeleted: true }),
        ],
        nextCursor: null,
      }),
    });
    renderApp("/account/sign-ins");

    expect(await screen.findByText("Passkey added")).toBeVisible();
    expect(screen.getByText("Passkey renamed")).toBeVisible();
    expect(screen.getByText("Sign-in confirmed")).toBeVisible();
    expect(screen.getAllByText("With a passkey.")).toHaveLength(2);
    expect(
      screen.getByText(
        "Their recovery codes were deleted, as signing in no longer asks them for a second step.",
      ),
    ).toBeVisible();
  });
});
