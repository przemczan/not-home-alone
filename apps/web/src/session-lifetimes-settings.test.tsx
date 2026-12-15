import { problemTypes, type SessionLifetimes } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const defaults: SessionLifetimes = {
  ownIdleMinutes: 43_200,
  ownMaxMinutes: 259_200,
  sharedIdleMinutes: 60,
  sharedMaxMinutes: 720,
};

const url = "/api/v1/settings/session-lifetimes";

const securityUrl = "/api/v1/settings/security";
const securitySettings = {
  auditRetentionDays: 365,
  signInFailuresPerMinute: 30,
  signInFailuresPerHour: 100,
};

/** The loaded group: the one loading is another element, which the form replaces. */
async function lifetimesGroup(): Promise<HTMLElement> {
  await screen.findByRole("group", { name: "On a member's own device" });
  return screen.getByRole("region", { name: "Session lifetimes" });
}

/** A field by its device's group, the lifetime's label, and for a shared device its unit. */
async function lifetimeField(
  device: "On a member's own device" | "On a shared device",
  label: string,
  unit?: "Hours" | "Minutes",
): Promise<HTMLElement> {
  const group = await lifetimesGroup();
  const deviceGroup = await within(group).findByRole("group", { name: device });
  if (unit === undefined) return within(deviceGroup).getByLabelText(label);
  return within(within(deviceGroup).getByRole("group", { name: label })).getByLabelText(unit);
}

describe("Settings › Sign-in › Session lifetimes", () => {
  it("shows own-device lifetimes in days and shared ones in hours and minutes", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${securityUrl}`]: () => securitySettings,
      [`GET ${url}`]: () => defaults,
    });
    renderApp("/settings/sign-in");

    const group = await lifetimesGroup();
    const own = await within(group).findByRole("group", { name: "On a member's own device" });
    expect(within(own).getByLabelText("Ends when unused for")).toHaveValue("30");
    expect(within(own).getByLabelText("Ends at most after")).toHaveValue("180");
    const shared = within(group).getByRole("group", { name: "On a shared device" });
    const sharedIdle = within(shared).getByRole("group", { name: "Ends when unused for" });
    expect(within(sharedIdle).getByLabelText("Hours")).toHaveValue("1");
    expect(within(sharedIdle).getByLabelText("Minutes")).toHaveValue("0");
    expect(sharedIdle).toHaveAccessibleDescription(
      "From 5 minutes to 24 hours, and no longer than on an own device.",
    );
    const sharedMax = within(shared).getByRole("group", { name: "Ends at most after" });
    expect(within(sharedMax).getByLabelText("Hours")).toHaveValue("12");
    expect(within(sharedMax).getByLabelText("Minutes")).toHaveValue("0");
  });

  it("saves all four lifetimes in minutes, asking for the password first", async () => {
    let confirmed = false;
    const changed: SessionLifetimes = {
      ownIdleMinutes: 20_160,
      ownMaxMinutes: 129_600,
      sharedIdleMinutes: 30,
      sharedMaxMinutes: 270,
    };
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      [`GET ${securityUrl}`]: () => securitySettings,
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => (confirmed ? changed : problem(problemTypes.recentSignInRequired, 403)),
    });
    const { user } = renderApp("/settings/sign-in");

    const fields: readonly [HTMLElement, string][] = [
      [await lifetimeField("On a member's own device", "Ends when unused for"), "14"],
      [await lifetimeField("On a member's own device", "Ends at most after"), "90"],
      [await lifetimeField("On a shared device", "Ends when unused for", "Hours"), "0"],
      [await lifetimeField("On a shared device", "Ends when unused for", "Minutes"), "30"],
      [await lifetimeField("On a shared device", "Ends at most after", "Hours"), "4"],
      [await lifetimeField("On a shared device", "Ends at most after", "Minutes"), "30"],
    ];
    for (const [field, value] of fields) {
      await user.clear(field);
      await user.type(field, value);
    }
    const group = await lifetimesGroup();
    await user.click(within(group).getByRole("button", { name: "Save changes" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm password" }));

    expect(
      await within(screen.getByRole("region", { name: "Notifications" })).findByText(
        "Session lifetimes saved.",
      ),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([
      changed,
      changed,
    ]);
  });

  it.each([
    [
      "On a member's own device",
      "Ends when unused for",
      undefined,
      "abc",
      "Enter a number of days, with two decimals at most.",
    ],
    [
      "On a member's own device",
      "Ends when unused for",
      undefined,
      "366",
      "Enter from 1 hour to 365 days.",
    ],
    [
      "On a member's own device",
      "Ends at most after",
      undefined,
      "20",
      "Enter from 30 days to 3,650 days.",
    ],
    ["On a shared device", "Ends when unused for", "Hours", "25", "Enter from 5 minutes to 1 day."],
    ["On a shared device", "Ends at most after", "Hours", "0", "Enter from 1 hour to 7 days."],
  ] as const)(
    "refuses %s › %s %s %j with a message, sending nothing",
    async (device, label, unit, value, message) => {
      const calls = stubApi({
        "GET /api/v1/session": () => signedInAs(),
        [`GET ${securityUrl}`]: () => securitySettings,
        [`GET ${url}`]: () => defaults,
      });
      const { user } = renderApp("/settings/sign-in");

      const input = await lifetimeField(device, label, unit);
      const group = await lifetimesGroup();
      await user.clear(input);
      await user.type(input, value);
      await user.click(within(group).getByRole("button", { name: "Save changes" }));

      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAccessibleDescription(message);
      expect(calls.some((call) => call.method === "PUT")).toBe(false);
    },
  );
});
