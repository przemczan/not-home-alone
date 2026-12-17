import {
  defaultTaskReminderSetting,
  problemTypes,
  taskReminderSettingSchema,
  type NotificationSettings,
  type TaskReminderSetting,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const reminderSettingUrl = "/api/v1/tasks/reminder-setting";

const notificationSettings: NotificationSettings = {
  timeZone: "Europe/Warsaw",
  quietHours: { enabled: false, from: "22:00", to: "07:00" },
  emailAvailability: "available",
  types: [
    {
      type: "tasks.task-reminder",
      moduleKey: "tasks",
      namespace: "tasks",
      labelKey: "notifications.taskReminder.settingsLabel",
      inApp: true,
      push: true,
      email: false,
      emailOffered: true,
    },
  ],
};

/** The fake server's reminder setting for the member, which a PUT changes and answers. */
function reminderApi(routes: ApiRoutes = {}) {
  let setting: TaskReminderSetting = defaultTaskReminderSetting;
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "tasks", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/notifications/push": () => ({
      vapidPublicKey: "BAECAw",
      sharedDevice: false,
      subscription: null,
    }),
    "GET /api/v1/account/notification-settings": () => notificationSettings,
    [`GET ${reminderSettingUrl}`]: () => setting,
    [`PUT ${reminderSettingUrl}`]: (call) => {
      setting = taskReminderSettingSchema.parse(call.body);
      return setting;
    },
    ...routes,
  });
}

/** The Tasks card of Account › Notifications, by its types' list. */
async function tasksCard(): Promise<HTMLElement> {
  const list = await screen.findByRole("list", { name: "Tasks" });
  const card = list.parentElement;
  if (card === null) throw new Error("The Tasks list has no card.");
  return card;
}

describe("Account › Notifications › task reminders", () => {
  it("shows the member's setting at the top of the Tasks card", async () => {
    reminderApi();
    renderApp("/account/notifications", [tasksSurface]);

    const card = await tasksCard();
    expect(await within(card).findByLabelText("Tasks with only a date: remind me at")).toHaveValue(
      "08:00",
    );
    const before = within(card).getByLabelText("Tasks with a time: remind me");
    expect(before).toHaveDisplayValue("1 hour before");
    expect(
      within(before)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "At the due time",
      "5 minutes before",
      "10 minutes before",
      "15 minutes before",
      "30 minutes before",
      "1 hour before",
      "2 hours before",
      "3 hours before",
      "1 day before",
    ]);
    expect(within(card).getByRole("link", { name: "Change it on your profile" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
  });

  it("is a Section with one card, the time sm and the choice md, saved by the card", async () => {
    reminderApi();
    renderApp("/account/notifications", [tasksSurface]);

    const section = within(await screen.findByRole("region", { name: "Task reminders" }));
    expect(
      section.getByText("The time follows your own time zone, Europe/Warsaw.", { exact: false }),
    ).toBeVisible();
    const dayTime = await section.findByLabelText("Tasks with only a date: remind me at");
    expect(dayTime.closest(".w-field-sm")).not.toBeNull();
    const before = section.getByLabelText("Tasks with a time: remind me");
    expect(before.closest(".w-field-md")).not.toBeNull();
    expect(
      section.getByRole("button", { name: "Save reminders" }).closest("footer"),
    ).not.toBeNull();
  });

  it("saves a changed setting and says so", async () => {
    const calls = reminderApi();
    const { user } = renderApp("/account/notifications", [tasksSurface]);
    const card = await tasksCard();
    const dayTime = await within(card).findByLabelText("Tasks with only a date: remind me at");

    await user.clear(dayTime);
    await user.type(dayTime, "07:30");
    await user.selectOptions(
      within(card).getByLabelText("Tasks with a time: remind me"),
      "15 minutes before",
    );
    await user.click(within(card).getByRole("button", { name: "Save reminders" }));

    expect(await screen.findByText("Reminders saved")).toBeVisible();
    expect(
      calls.find((call) => call.method === "PUT" && call.path === reminderSettingUrl)?.body,
    ).toEqual({ dayTime: "07:30", minutesBefore: 15 });
  });

  it("shows why the setting wasn't saved", async () => {
    reminderApi({
      [`PUT ${reminderSettingUrl}`]: () => problem(problemTypes.busy, 503),
    });
    const { user } = renderApp("/account/notifications", [tasksSurface]);
    const card = await tasksCard();
    await within(card).findByLabelText("Tasks with only a date: remind me at");

    await user.click(within(card).getByRole("button", { name: "Save reminders" }));

    expect(await within(card).findByRole("alert")).toBeVisible();
    expect(screen.queryByText("Reminders saved")).toBeNull();
  });
});
