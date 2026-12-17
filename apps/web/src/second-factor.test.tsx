import { problemTypes, type SecondFactorPending, type Session } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, signedOut, stubApi, type ApiCall } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const pending: SecondFactorPending = {
  methods: ["totp", "recovery-code"],
  expiresAt: "2026-12-12T10:05:00.000Z",
};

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

/**
 * The server of a member with an authenticator app: the password starts the second-factor step,
 * which `123456` or the recovery code `abcde-12345` finishes.
 */
function stubSecondFactorServer(initial: Session = signedOut()) {
  let session = initial;
  const calls = stubApi({
    "GET /api/v1/session": () => session,
    "POST /api/v1/session": () => {
      session = signedOut(false, pending);
      return { signedIn: false, secondFactorRequired: true, ...pending };
    },
    "POST /api/v1/session/second-factor": (call) => {
      const code = codeOf(call.body);
      if (code !== "123456" && code !== "abcde-12345") {
        return problem(problemTypes.secondFactorFailed, 401, { reasons: ["wrong-code"] });
      }
      session = signedInAs();
      return session;
    },
  });
  return calls;
}

const answers = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.path === "/api/v1/session/second-factor").map((call) => call.body);

describe("signing in with a second factor", () => {
  it("asks for the authenticator app's code after the password, and says when it's wrong", async () => {
    const calls = stubSecondFactorServer();
    const { router, user } = renderApp("/sign-in?next=%2Fmembers");

    await user.type(await screen.findByLabelText("Username"), "anna");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Authenticator code" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("Enter the 6 digits your app shows.")).toBeVisible();

    await enterCode(user, "111111");
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(
      await screen.findByText(
        "That code is wrong or has expired. Enter the code your app shows now.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Digit 1 of 6" })).toHaveValue("");

    await enterCode(user, "123456");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe("/members");
    });
    expect(answers(calls)).toEqual([
      { method: "totp", code: "111111" },
      { method: "totp", code: "123456" },
    ]);
  });

  it("keeps the code step after a reload, and takes a recovery code instead", async () => {
    const calls = stubSecondFactorServer(signedOut(false, pending));
    const { router, user } = renderApp("/sign-in");

    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Use a recovery code" }));

    const field = screen.getByLabelText("Recovery code");
    await user.type(field, "wrong-code");
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(
      await screen.findByText("That recovery code is wrong or was used already."),
    ).toBeVisible();

    // Back to the app's code and over again, the recovery code typed stays.
    await user.click(screen.getByRole("button", { name: "Use your authenticator app" }));
    expect(screen.getByRole("group", { name: "Authenticator code" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Use a recovery code" }));
    await user.clear(screen.getByLabelText("Recovery code"));
    await user.type(screen.getByLabelText("Recovery code"), " abcde-12345 ");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
    expect(answers(calls)).toEqual([
      { method: "recovery-code", code: "wrong-code" },
      { method: "recovery-code", code: "abcde-12345" },
    ]);
  });

  it("goes back to the password when the sign-in has ended", async () => {
    stubApi({
      "GET /api/v1/session": () => signedOut(false, pending),
      "POST /api/v1/session/second-factor": () => problem(problemTypes.signInRequired, 401),
    });
    const { user } = renderApp("/sign-in");

    await screen.findByRole("heading", { name: "Enter your code" });
    await enterCode(user, "123456");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(
      screen.getByText(
        "Signing in took too long or had too many wrong codes. Enter your password again.",
      ),
    ).toBeVisible();
  });

  it("offers only the ways the member has, and ends the sign-in on Start over", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () =>
        signedOut(false, { methods: ["recovery-code"], expiresAt: pending.expiresAt }),
      "DELETE /api/v1/session": () => signedOut(false),
    });
    const { user } = renderApp("/sign-in");

    expect(await screen.findByLabelText("Recovery code")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Use your authenticator app" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    // Signing out clears the challenge's cookie, so a reload stays on the password.
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });
});

const admin = () => signedInAs({ secondFactorEnrolmentRequired: true });

describe("an admin without a second factor", () => {
  const methods = {
    methods: [{ kind: "password" }],
    secondFactors: [],
    recoveryCodesLeft: 0,
    secondFactorRequired: true,
    secondStepRequired: false,
  };

  it("sees a banner on every page that leads to Account › Sign-in methods", async () => {
    stubApi({
      "GET /api/v1/session": admin,
      "GET /api/v1/modules": () => ({ modules: [] }),
      "GET /api/v1/account/sign-in-methods": () => methods,
    });
    const { router, user } = renderApp("/");

    const prompt =
      "As an admin, you need a passkey or an authenticator app as a second step when you sign in. Until you add one, you act as a Parent.";
    expect(await screen.findByText(prompt)).toBeVisible();
    // A warning under the page's header, so the title stays where every page has it.
    const banner = screen.getByText(prompt).closest("[role=status]");
    expect(banner).toHaveTextContent("Add a second step");
    if (banner === null) throw new Error("The banner is no status.");
    expect(
      screen.getByRole("heading", { level: 1, name: "Today" }).compareDocumentPosition(banner) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(screen.getByRole("link", { name: "Add a passkey or app" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/sign-in-methods");
    // The page says so in its own section, not in a banner as well.
    expect(await screen.findAllByText(prompt)).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Add a passkey or app" })).toBeNull();
  });

  it("finds Settings, whose pages say to add one first", async () => {
    stubApi({ "GET /api/v1/session": admin });
    const { user } = renderApp("/settings/family");

    expect(
      await screen.findByRole("heading", {
        name: "Add a passkey or an authenticator app",
        level: 1,
      }),
    ).toBeVisible();
    expect(screen.queryByLabelText(/^Family name/)).toBeNull();
    expect(screen.getAllByRole("link", { name: "Add a passkey or app" })).toHaveLength(1);

    await user.click(
      within(await screen.findByRole("navigation", { name: "Main" })).getByRole("button", {
        name: "More",
      }),
    );
    expect(
      within(screen.getByRole("dialog", { name: "More" })).getByRole("link", { name: "Settings" }),
    ).toBeVisible();
  });

  it("sees no banner once they have one", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
    });
    renderApp("/");

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add a passkey or app" })).toBeNull();
    expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
  });
});
