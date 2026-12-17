import {
  problemTypes,
  type EmailSendingFailure,
  type EmailSettings,
  type MailServer,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const mailServer: MailServer = {
  host: "smtp.example.com",
  port: 587,
  security: "starttls",
  username: "family@example.com",
  passwordSet: true,
  senderAddress: "family@example.com",
  senderName: "The Smiths",
};

const saved: EmailSettings = { mailServer };
const off: EmailSettings = { mailServer: null };

const url = "/api/v1/settings/email";
const testUrl = `${url}/test`;

/** Opens Settings › Email as an admin, the server answering the settings as given. */
function showEmailSettings(settings: EmailSettings, routes: ApiRoutes = {}) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    [`GET ${url}`]: () => settings,
    ...routes,
  });
  return { calls, ...renderApp("/settings/email") };
}

describe("Settings › Email", () => {
  it("lets an admin reach it through the Settings tabs and shows the saved mail server", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => saved,
    });
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    await user.click(within(sections).getByRole("link", { name: "Email" }));

    expect(router.state.location.pathname).toBe("/settings/email");
    expect(await screen.findByLabelText("Host")).toHaveValue("smtp.example.com");
    expect(screen.getByLabelText("Port")).toHaveValue("587");
    expect(screen.getByLabelText("Security")).toHaveValue("starttls");
    expect(screen.getByLabelText(/^Username/)).toHaveValue("family@example.com");
    expect(screen.getByLabelText("Sender address")).toHaveValue("family@example.com");
    expect(screen.getByLabelText(/^Sender name/)).toHaveValue("The Smiths");
    expect(
      screen.getByText("Email is on: NotHomeAlone sends email through this mail server."),
    ).toBeVisible();
    // The password is shown as saved, never as a value.
    const password = screen.getByLabelText("Password");
    expect(password).toHaveValue("");
    expect(password).toHaveAttribute("placeholder", "Saved — type to change");
    expect(screen.getByRole("button", { name: "Turn off email" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Send test email" })).toBeEnabled();
  });

  it("shows email as off, with the form to set it up and no test email", async () => {
    showEmailSettings(off);

    expect(
      await screen.findByText("Email is off. Set up a mail server to turn it on."),
    ).toBeVisible();
    expect(screen.getByLabelText("Host")).toHaveValue("");
    expect(screen.getByLabelText("Port")).toHaveValue("587");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("placeholder");
    expect(screen.queryByRole("button", { name: "Turn off email" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear password" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send test email" })).toBeDisabled();
    expect(screen.getByText("Save a mail server first.")).toBeVisible();
  });

  it("says when the settings can't be loaded, and loads them on Try again", async () => {
    let failing = true;
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => (failing ? problem("/problems/internal", 500) : saved),
    });
    const { user } = renderApp("/settings/email");

    expect(await screen.findByText("Couldn't load the email settings.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Host")).toHaveValue("smtp.example.com");
  });

  it("leaves the password out when it wasn't touched", async () => {
    const { calls, user } = showEmailSettings(saved, { [`PUT ${url}`]: () => saved });

    const port = await screen.findByLabelText("Port");
    await user.clear(port);
    await user.type(port, "2525");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Email settings saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      mailServer: {
        host: "smtp.example.com",
        port: 2525,
        security: "starttls",
        username: "family@example.com",
        senderAddress: "family@example.com",
        senderName: "The Smiths",
      },
    });
  });

  it("sends a new password when one is typed", async () => {
    const { calls, user } = showEmailSettings(saved, { [`PUT ${url}`]: () => saved });

    await user.type(await screen.findByLabelText("Password"), "app password");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Email settings saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
      mailServer: { password: "app password" },
    });
    // Saved, the field empties again.
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("sends null for a cleared password", async () => {
    const { calls, user } = showEmailSettings(saved, {
      [`PUT ${url}`]: () => ({ mailServer: { ...mailServer, passwordSet: false } }),
    });

    await user.click(await screen.findByRole("button", { name: "Clear password" }));
    expect(screen.getByText("The saved password will be removed when you save.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Email settings saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({
      mailServer: { password: null },
    });
  });

  it("sets up a new mail server, unsigned and nameless, with the port following the security", async () => {
    const { calls, user } = showEmailSettings(off, {
      [`PUT ${url}`]: () => ({
        mailServer: { ...mailServer, port: 465, security: "tls", username: null, senderName: null },
      }),
    });

    await user.type(await screen.findByLabelText("Host"), "smtp.example.com");
    await user.selectOptions(screen.getByLabelText("Security"), "tls");
    expect(screen.getByLabelText("Port")).toHaveValue("465");
    expect(screen.getByText("Encrypted from the start, usually port 465.")).toBeVisible();
    await user.type(screen.getByLabelText("Sender address"), "family@example.com");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Email settings saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      mailServer: {
        host: "smtp.example.com",
        port: 465,
        security: "tls",
        username: null,
        senderAddress: "family@example.com",
        senderName: null,
      },
    });
  });

  it("refuses a missing host, a bad port and a bad sender address, sending nothing", async () => {
    const { calls, user } = showEmailSettings(off);

    const port = await screen.findByLabelText("Port");
    await user.clear(port);
    await user.type(port, "70000");
    await user.type(screen.getByLabelText("Sender address"), "not an address");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByLabelText("Host")).toHaveAccessibleDescription(
      "Enter the mail server's host name or address.",
    );
    expect(port).toHaveAccessibleDescription("Enter a port from 1 to 65535.");
    expect(screen.getByLabelText("Sender address")).toHaveAccessibleDescription(
      "Enter an email address, such as family@example.com.",
    );
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("turns email off after asking", async () => {
    const { calls, user } = showEmailSettings(saved, { [`PUT ${url}`]: () => off });

    await user.click(await screen.findByRole("button", { name: "Turn off email" }));
    const dialog = await screen.findByRole("dialog", { name: "Turn off email?" });
    await user.click(within(dialog).getByRole("button", { name: "Turn off" }));

    expect(await screen.findByText("Email turned off.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ mailServer: null });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Email is off. Set up a mail server to turn it on.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send test email" })).toBeDisabled();
  });

  it("asks for the password when the server wants a recent sign-in, then saves", async () => {
    let confirmed = false;
    const { calls, user } = showEmailSettings(saved, {
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      [`PUT ${url}`]: () => (confirmed ? saved : problem(problemTypes.recentSignInRequired, 403)),
    });

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Email settings saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when only an admin may change the settings", async () => {
    const { user } = showEmailSettings(saved, {
      [`PUT ${url}`]: () => problem(problemTypes.forbidden, 403),
    });

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Only an admin can change the email settings.")).toBeVisible();
  });

  it("says when the server refuses the values", async () => {
    const { user } = showEmailSettings(saved, {
      [`PUT ${url}`]: () => problem(problemTypes.validationFailed, 400),
    });

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("The server refused these values. Check them and try again."),
    ).toBeVisible();
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${url}`]: () => saved,
    });
    renderApp("/settings/email");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(screen.queryByLabelText("Host")).toBeNull();
    expect(calls.some((call) => call.path === url)).toBe(false);
  });
});

describe("Settings › Email › Test email", () => {
  it("sends a test email to the address and says it went", async () => {
    const { calls, user } = showEmailSettings(saved, {
      [`POST ${testUrl}`]: () => new Response(null, { status: 204 }),
    });

    await user.type(await screen.findByLabelText("Send to"), "anna@example.com");
    await user.click(screen.getByRole("button", { name: "Send test email" }));

    expect(await screen.findByText("Test email sent to anna@example.com.")).toBeVisible();
    expect(calls.find((call) => call.path === testUrl)?.body).toEqual({
      to: "anna@example.com",
    });
  });

  it("refuses an address that isn't one, sending nothing", async () => {
    const { calls, user } = showEmailSettings(saved);

    const to = await screen.findByLabelText("Send to");
    await user.type(to, "anna");
    await user.click(screen.getByRole("button", { name: "Send test email" }));

    expect(to).toHaveAccessibleDescription("Enter an email address, such as you@example.com.");
    expect(calls.some((call) => call.path === testUrl)).toBe(false);
  });

  it.each<[string, () => Response, string]>([
    [
      "email is off",
      () => problem(problemTypes.emailNotSet, 409),
      "Email is off. Save a mail server first.",
    ],
    ...(
      [
        [
          "connection-failed",
          "Couldn't connect to the mail server. Check the host, port and security.",
        ],
        [
          "authentication-failed",
          "The mail server refused the sign-in. Check the username and password.",
        ],
        [
          "rejected",
          "The mail server rejected the email. Check the sender address and the address you sent to.",
        ],
      ] as const satisfies readonly (readonly [EmailSendingFailure, string])[]
    ).map(([reason, words]): [string, () => Response, string] => [
      reason,
      () => problem(problemTypes.emailSendingFailed, 502, { reasons: [reason] }),
      words,
    ]),
    [
      "rate-limited",
      () => problem(problemTypes.rateLimited, 429),
      "Too many test emails. Wait a minute and try again.",
    ],
  ])("says why the test email wasn't sent: %s", async (_case, answer, words) => {
    const { user } = showEmailSettings(saved, { [`POST ${testUrl}`]: answer });

    await user.type(await screen.findByLabelText("Send to"), "anna@example.com");
    await user.click(screen.getByRole("button", { name: "Send test email" }));

    expect(await screen.findByText(words)).toBeVisible();
    expect(screen.queryByText(/^Test email sent/)).toBeNull();
  });
});
