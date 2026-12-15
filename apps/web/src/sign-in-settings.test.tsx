import { problemTypes, type SecuritySettings } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const defaults: SecuritySettings = {
  auditRetentionDays: 365,
  signInFailuresPerMinute: 30,
  signInFailuresPerHour: 100,
};

const url = "/api/v1/settings/security";

describe("Settings › Sign-in", () => {
  it("lets an admin reach it through the Settings tabs and shows the limits", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => defaults,
    });
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    await user.click(within(sections).getByRole("link", { name: "Sign-in" }));

    expect(await screen.findByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/sign-in");
    const limits = await screen.findByRole("region", { name: "Failed sign-in limits" });
    expect(within(limits).getByLabelText("Failed sign-ins a minute")).toHaveValue("30");
    expect(within(limits).getByLabelText("Failed sign-ins an hour")).toHaveValue("100");
  });

  it("saves both limits with the retention as it is", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => ({
        ...defaults,
        signInFailuresPerMinute: 10,
        signInFailuresPerHour: 50,
      }),
    });
    const { user } = renderApp("/settings/sign-in");

    const perMinute = await screen.findByLabelText("Failed sign-ins a minute");
    const perHour = screen.getByLabelText("Failed sign-ins an hour");
    await user.clear(perMinute);
    await user.type(perMinute, "10");
    await user.clear(perHour);
    await user.type(perHour, "50");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Failed sign-in limits saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      auditRetentionDays: 365,
      signInFailuresPerMinute: 10,
      signInFailuresPerHour: 50,
    });
  });

  it.each([
    ["Failed sign-ins a minute", "abc", "Enter a whole number."],
    ["Failed sign-ins a minute", "0", "Enter at least 1."],
    ["Failed sign-ins a minute", "1001", "Enter at most 1000."],
    ["Failed sign-ins an hour", "29", "Enter at least the limit a minute, 30."],
    ["Failed sign-ins an hour", "10001", "Enter at most 10000."],
  ])(
    "refuses %s %j with a message on the field, sending nothing",
    async (label, value, message) => {
      const calls = stubApi({
        "GET /api/v1/session": () => signedInAs(),
        [`GET ${url}`]: () => defaults,
      });
      const { user } = renderApp("/settings/sign-in");

      const input = await screen.findByLabelText(label);
      await user.clear(input);
      await user.type(input, value);
      await user.click(screen.getByRole("button", { name: "Save changes" }));

      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAccessibleDescription(message);
      expect(calls.some((call) => call.method === "PUT")).toBe(false);
    },
  );

  it("asks for the password when the server wants a recent sign-in, then saves", async () => {
    let confirmed = false;
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () =>
        confirmed ? defaults : problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm password" }));

    expect(await screen.findByText("Failed sign-in limits saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when the server refuses the values", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => problem(problemTypes.validationFailed, 400),
    });
    const { user } = renderApp("/settings/sign-in");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("The server refused these values. Check them and try again."),
    ).toBeVisible();
  });

  it("says when the settings can't be loaded", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => problem("/problems/internal", 500),
    });
    renderApp("/settings/sign-in");

    const limits = await screen.findByRole("region", { name: "Failed sign-in limits" });
    expect(
      await within(limits).findByText("Couldn't load the failed sign-in limits."),
    ).toBeVisible();
    expect(within(limits).getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${url}`]: () => defaults,
    });
    renderApp("/settings/sign-in");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(calls.some((call) => call.path === url)).toBe(false);
  });
});
