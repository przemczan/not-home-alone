import { familySchema, problemTypes, type Family } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const defaults: Family = { name: "Kowalscy", timeZone: "Europe/Warsaw" };

const url = "/api/v1/settings/family";

describe("Settings › Family", () => {
  it("lets an admin reach it through the Settings tabs and shows the values", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs({}, defaults),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => defaults,
    });
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    await user.click(within(sections).getByRole("link", { name: "Family" }));

    expect(await screen.findByRole("heading", { name: "Family" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/family");
    expect(await screen.findByLabelText("Family name")).toHaveValue("Kowalscy");
    const timeZone = screen.getByLabelText("Time zone");
    expect(timeZone).toHaveValue("Europe/Warsaw");
    expect(within(timeZone).getByRole("option", { name: "UTC" })).toBeInTheDocument();
    expect(within(timeZone).getByRole("option", { name: "America/New York" })).toHaveValue(
      "America/New_York",
    );
  });

  it("says when the settings can't be loaded", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => problem("/problems/internal", 500),
    });
    renderApp("/settings/family");

    expect(await screen.findByText("Couldn't load the family settings. Try again.")).toBeVisible();
  });

  it("saves the name and time zone, and the header shows the new name", async () => {
    let family: Family = { name: null, timeZone: "Europe/Warsaw" };
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({}, family),
      [`GET ${url}`]: () => family,
      [`PUT ${url}`]: (call) => {
        family = familySchema.parse(call.body);
        return family;
      },
    });
    const { user } = renderApp("/settings/family");

    const nameInput = await screen.findByLabelText("Family name");
    const banner = screen.getByRole("banner");
    expect(nameInput).toHaveValue("");
    expect(within(banner).getByText("NotHomeAlone")).toBeVisible();

    await user.type(nameInput, " Nowakowie ");
    await user.selectOptions(screen.getByLabelText("Time zone"), "UTC");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "Nowakowie",
      timeZone: "UTC",
    });
    expect(nameInput).toHaveValue("Nowakowie");
    expect(await within(banner).findByText("Nowakowie")).toBeVisible();

    // An edit after the save takes "Saved" away, as the values shown are no longer the saved ones.
    await user.type(nameInput, "x");
    expect(screen.queryByText("Saved.")).toBeNull();
  });

  it("sends an empty name to take the family's name away", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({}, defaults),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => ({ ...defaults, name: null }),
    });
    const { user } = renderApp("/settings/family");

    await user.clear(await screen.findByLabelText("Family name"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      name: "",
      timeZone: "Europe/Warsaw",
    });
  });

  it("refuses a name over 60 characters, sending nothing", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
    });
    const { user } = renderApp("/settings/family");

    const nameInput = await screen.findByLabelText("Family name");
    await user.clear(nameInput);
    await user.type(nameInput, "x".repeat(61));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAccessibleDescription("Use at most 60 characters.");
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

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
    const { user } = renderApp("/settings/family");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm password" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when the password isn't confirmed", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/family");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(
      await screen.findByText("Confirm your password to change the family settings."),
    ).toBeVisible();
  });

  it("says when the server refuses the values", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => problem(problemTypes.validationFailed, 400),
    });
    const { user } = renderApp("/settings/family");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("The server refused these values. Check them and try again."),
    ).toBeVisible();
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${url}`]: () => defaults,
    });
    renderApp("/settings/family");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(screen.queryByLabelText("Family name")).toBeNull();
    expect(calls.some((call) => call.path === url)).toBe(false);
  });
});
