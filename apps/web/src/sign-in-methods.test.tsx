import {
  problemTypes,
  type SecondFactor,
  type SignInMethods,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const path = "/account/sign-in-methods";
const url = "/api/v1/account/sign-in-methods";

const phone: SecondFactor = {
  id: "3e9c7a4b-5f6d-4e8f-9a2b-3c4d5e6f7a8b",
  kind: "totp",
  name: "Phone",
  createdAt: "2026-12-01T08:00:00.000Z",
  lastUsedAt: null,
};

const tablet: SecondFactor = {
  id: "4fad8b5c-6a7e-4f9a-8b3c-4d5e6f7a8b9c",
  kind: "totp",
  name: "Tablet",
  createdAt: "2026-12-12T10:00:00.000Z",
  lastUsedAt: null,
};

const withPhone: SignInMethods = {
  methods: [{ kind: "password" }],
  secondFactors: [phone],
  recoveryCodesLeft: 7,
  secondFactorRequired: true,
  secondStepRequired: true,
};

const enrolment: TotpEnrolment = {
  enrolmentToken: "new-enrolment",
  qrCode: "data:image/svg+xml;base64,PHN2Zy8+",
  setupKey: "JBSWY3DPEHPK3PXP",
  otpauthUri: "otpauth://totp/NotHomeAlone:ola?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
  expiresAt: "2026-12-12T10:15:00.000Z",
};

const recoveryCodes = Array.from({ length: 10 }, (_, index) => `fresh${String(index)}-abcde`);

const noContent = () => new Response(null, { status: 204 });

/** The code a second-factor request sends. */
function codeOf(body: unknown): string | undefined {
  return typeof body === "object" &&
    body !== null &&
    "code" in body &&
    typeof body.code === "string"
    ? body.code
    : undefined;
}

async function enterCode(user: UserEvent, code: string) {
  await user.click(screen.getByRole("textbox", { name: "Digit 1 of 6" }));
  await user.keyboard(code);
}

async function savedAndDone(user: UserEvent) {
  const done = screen.getByRole("button", { name: "Done" });
  expect(done).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: "I saved my recovery codes" }));
  await user.click(done);
}

describe("Account › Sign-in methods", () => {
  it("opens from the account menu and shows the password, the apps and the codes left", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => withPhone,
    });
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign-in methods" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign-in methods" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(router.state.location.pathname).toBe(path);
    expect(await screen.findByText("You sign in with your username and password.")).toBeVisible();
    // The password is the only way of signing in, so it stays.
    expect(screen.getByRole("button", { name: "Remove password" })).toBeDisabled();
    const apps = screen.getByRole("list", { name: "Authenticator apps" });
    expect(within(apps).getByText("Phone")).toBeVisible();
    expect(within(apps).getByText(/never used/)).toBeVisible();
    expect(screen.getByText("7 of 10 left")).toBeVisible();
  });

  it("adds an authenticator app with its first code, and names it", async () => {
    let methods = withPhone;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => methods,
      "POST /api/v1/account/second-factors/totp/start": () => enrolment,
      "POST /api/v1/account/second-factors/totp": (call) => {
        const code = codeOf(call.body);
        if (code !== "123456") {
          return problem(problemTypes.secondFactorFailed, 422, { reasons: ["wrong-code"] });
        }
        methods = { ...withPhone, secondFactors: [phone, tablet] };
        return Response.json({ secondFactor: tablet, recoveryCodes: null }, { status: 201 });
      },
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Add app" }));
    const dialog = await screen.findByRole("dialog", { name: "Add an authenticator app" });
    expect(
      within(dialog).getByRole("img", { name: "QR code for your authenticator app" }),
    ).toHaveAttribute("src", enrolment.qrCode);
    expect(
      within(dialog).getByRole("group", { name: "Can't scan it? Enter this key" }),
    ).toHaveTextContent(enrolment.setupKey);
    const name = within(dialog).getByLabelText("Name it");
    expect(name).toHaveValue("Authenticator app");
    await user.clear(name);
    await user.type(name, "Tablet");
    await enterCode(user, "111111");
    await user.click(within(dialog).getByRole("button", { name: "Add app" }));
    expect(
      await within(dialog).findByText(
        "That code is wrong. Check that the app's time is right and enter the code it shows now.",
      ),
    ).toBeVisible();

    await enterCode(user, "123456");
    await user.click(within(dialog).getByRole("button", { name: "Add app" }));

    const apps = screen.getByRole("list", { name: "Authenticator apps" });
    expect(await within(apps).findByText("Tablet")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Add an authenticator app" })).toBeNull();
    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(within(notifications).getByText("Authenticator app added.")).toBeVisible();
    expect(
      calls
        .filter((call) => call.path === "/api/v1/account/second-factors/totp")
        .map((call) => call.body),
    ).toEqual([
      { enrolmentToken: "new-enrolment", code: "111111", name: "Tablet" },
      { enrolmentToken: "new-enrolment", code: "123456", name: "Tablet" },
    ]);
  });

  it("shows the recovery codes that come with the first app, once", async () => {
    let methods: SignInMethods = {
      ...withPhone,
      secondFactors: [],
      recoveryCodesLeft: 0,
      secondFactorRequired: false,
      secondStepRequired: false,
    };
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${url}`]: () => methods,
      "POST /api/v1/account/second-factors/totp/start": () => enrolment,
      "POST /api/v1/account/second-factors/totp": () => {
        methods = { ...withPhone, secondFactors: [phone], recoveryCodesLeft: 10 };
        return Response.json({ secondFactor: phone, recoveryCodes }, { status: 201 });
      },
    });
    const { user } = renderApp(path);

    expect(
      await screen.findByText("You get recovery codes with your first authenticator app."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create new codes" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add app" }));
    const dialog = await screen.findByRole("dialog", { name: "Add an authenticator app" });
    await enterCode(user, "123456");
    await user.click(within(dialog).getByRole("button", { name: "Add app" }));

    // Straight on to the codes, which can't be dismissed: no Cancel, no Close.
    const codes = await screen.findByRole("dialog", { name: "Save your recovery codes" });
    const list = within(codes).getByRole("list", { name: "Your recovery codes" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(10);
    expect(within(codes).queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(within(codes).queryByRole("button", { name: "Close" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Save your recovery codes" })).toBeVisible();
    await savedAndDone(user);

    await vi.waitFor(() => {
      expect(screen.queryByRole("list", { name: "Your recovery codes" })).toBeNull();
    });
    expect(await screen.findByText("10 of 10 left")).toBeVisible();
  });

  it("keeps an admin's last app, saying why", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => withPhone,
    });
    renderApp(path);

    const remove = await screen.findByRole("button", { name: "Remove Phone" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription(
      "As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one.",
    );
  });

  it("asks before removing an app, and says why the server kept an admin's last one", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      // Another of the admin's apps was removed elsewhere since the page loaded.
      [`GET ${url}`]: () => ({ ...withPhone, secondFactors: [phone, tablet] }),
      [`DELETE /api/v1/account/second-factors/${phone.id}`]: () =>
        problem(problemTypes.lastSecondFactor, 409),
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Remove Phone" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Phone?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText(
        "As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one.",
      ),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
    expect(screen.getByRole("list", { name: "Authenticator apps" })).toHaveTextContent("Phone");
  });

  it("removes an app once confirmed", async () => {
    let methods: SignInMethods = { ...withPhone, secondFactors: [phone, tablet] };
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => methods,
      [`DELETE /api/v1/account/second-factors/${tablet.id}`]: () => {
        methods = withPhone;
        return noContent();
      },
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Remove Tablet" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Tablet?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));

    await vi.waitFor(() => {
      expect(screen.queryByText("Tablet")).toBeNull();
    });
    expect(screen.getByRole("list", { name: "Authenticator apps" })).toHaveTextContent("Phone");
  });

  it("makes new recovery codes once confirmed, after the password is confirmed again", async () => {
    let confirmed = false;
    let methods = withPhone;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => methods,
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      "POST /api/v1/account/recovery-codes": () => {
        if (!confirmed) return problem(problemTypes.recentSignInRequired, 403);
        methods = { ...withPhone, recoveryCodesLeft: 10 };
        return { recoveryCodes };
      },
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Create new codes" }));
    const dialog = await screen.findByRole("dialog", { name: "Create new recovery codes?" });
    await user.click(within(dialog).getByRole("button", { name: "Create new codes" }));

    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(confirm).getByLabelText("Password"), "correct horse battery");
    await user.click(within(confirm).getByRole("button", { name: "Confirm" }));

    const codes = await screen.findByRole("dialog", { name: "Save your recovery codes" });
    const list = within(codes).getByRole("list", { name: "Your recovery codes" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(recoveryCodes);
    expect(calls.filter((call) => call.path === "/api/v1/account/recovery-codes")).toHaveLength(2);
    await savedAndDone(user);
    expect(await screen.findByText("10 of 10 left")).toBeVisible();
  });

  it("stays open while new recovery codes are made, so they are shown", async () => {
    const answer = Promise.withResolvers<{ recoveryCodes: string[] }>();
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => withPhone,
      "POST /api/v1/account/recovery-codes": () => answer.promise,
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Create new codes" }));
    const dialog = await screen.findByRole("dialog", { name: "Create new recovery codes?" });
    await user.click(within(dialog).getByRole("button", { name: "Create new codes" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Escape}");
    expect(dialog).toBeInTheDocument();

    answer.resolve({ recoveryCodes });
    expect(await screen.findByRole("dialog", { name: "Save your recovery codes" })).toBeVisible();
  });

  it("shows new recovery codes even when the methods can't be read again after", async () => {
    let made = false;
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => (made ? problem("/problems/internal", 500) : withPhone),
      "POST /api/v1/account/recovery-codes": () => {
        made = true;
        return { recoveryCodes };
      },
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Create new codes" }));
    const dialog = await screen.findByRole("dialog", { name: "Create new recovery codes?" });
    await user.click(within(dialog).getByRole("button", { name: "Create new codes" }));

    const codes = await screen.findByRole("dialog", { name: "Save your recovery codes" });
    expect(within(codes).getAllByRole("listitem")).toHaveLength(recoveryCodes.length);
    expect(await screen.findByText("Couldn't load your sign-in methods.")).toBeInTheDocument();
  });

  it("says a change needs the password confirmed when the member cancels", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => withPhone,
      "POST /api/v1/account/recovery-codes": () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Create new codes" }));
    const dialog = await screen.findByRole("dialog", { name: "Create new recovery codes?" });
    await user.click(within(dialog).getByRole("button", { name: "Create new codes" }));
    const confirm = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    // The refusal stays in the dialog it was asked from.
    expect(
      await within(dialog).findByText("Confirm your password to make this change."),
    ).toBeVisible();
  });

  it("changes the password", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => withPhone,
      "PUT /api/v1/account/password": noContent,
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Change password" }));
    const dialog = await screen.findByRole("dialog", { name: "Change your password" });
    const field = within(dialog).getByLabelText("New password");
    await user.type(field, "short");
    await user.click(within(dialog).getByRole("button", { name: "Change password" }));
    expect(
      await within(dialog).findByText("The password is too short. Use at least 12 characters."),
    ).toBeVisible();
    expect(field).toHaveFocus();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);

    await user.clear(field);
    await user.type(field, "a much longer passphrase");
    await user.click(within(dialog).getByRole("button", { name: "Change password" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Password changed.")).toBeVisible();
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Change your password" })).toBeNull();
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      password: "a much longer passphrase",
    });
  });

  it("removes the password while the member has another way of signing in", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({
        ...withPhone,
        methods: [
          { kind: "password" },
          { kind: "passkey", passkey: { ...phone, kind: "passkey", name: "Laptop" } },
        ],
      }),
      "DELETE /api/v1/account/password": () => problem(problemTypes.lastSignInMethod, 409),
    });
    const { user } = renderApp(path);

    await user.click(await screen.findByRole("button", { name: "Remove password" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove your password?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove password" }));

    expect(
      await screen.findByText(
        "Your password is your only way of signing in, so it can't be removed.",
      ),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("says when the methods can't be loaded, and tries again", async () => {
    let failing = true;
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => (failing ? problem("/problems/internal", 500) : withPhone),
    });
    const { user } = renderApp(path);

    expect(await screen.findByText("Couldn't load your sign-in methods.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You sign in with your username and password.")).toBeVisible();
  });
});
