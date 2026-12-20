import {
  GIB,
  MIB,
  problemTypes,
  type FileSettings,
  type Member,
  type StorageUse,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { surfaces } from "./surfaces.ts";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const defaults: FileSettings = {
  sizeLimitBytes: 100 * MIB,
  freeSpaceReserveBytes: 2 * GIB,
  freeSpaceBytes: Math.round(37.2 * GIB),
};

const url = "/api/v1/settings/files";

describe("Settings › Files", () => {
  it("lets an admin reach it through the Settings tabs and shows the values", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => defaults,
    });
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    expect(within(sections).getByRole("link", { name: "Modules" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.click(within(sections).getByRole("link", { name: "Files" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/files");
    expect(await screen.findByLabelText("Largest file")).toHaveValue("100");
    expect(screen.getByLabelText("Free-space reserve")).toHaveValue("2");
    expect(screen.getByText("Free space now: 37.2 GB")).toBeVisible();
    expect(screen.queryByText("Uploads will be refused until more space is free.")).toBeNull();
  });

  it("says the free space is unknown when the server can't read it", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({ ...defaults, freeSpaceBytes: null }),
    });
    renderApp("/settings/files");

    expect(await screen.findByText("Free space now: unknown")).toBeVisible();
  });

  it("says when the settings can't be loaded, and loads them on Try again", async () => {
    let failing = true;
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => (failing ? problem("/problems/internal", 500) : defaults),
    });
    const { user } = renderApp("/settings/files");

    expect(await screen.findByText("Couldn't load the file settings.")).toBeVisible();
    failing = false;
    await user.click(
      within(screen.getByRole("region", { name: "Upload limits" })).getByRole("button", {
        name: "Try again",
      }),
    );

    expect(await screen.findByLabelText("Largest file")).toHaveValue("100");
  });

  it.each([
    ["Largest file", "abc", "Enter a whole number of MB."],
    ["Largest file", "0", "Enter at least 1 MB."],
    ["Largest file", "10241", "Enter at most 10 GB."],
    ["Free-space reserve", "0.25", "Enter a number of GB, with one decimal at most."],
    ["Free-space reserve", "0.4", "Enter at least 0.5 GB."],
    ["Free-space reserve", "1025", "Enter at most 1,024 GB."],
  ])(
    "refuses %s %j with a message on the field, sending nothing",
    async (label, value, message) => {
      const calls = stubApi({
        "GET /api/v1/session": () => signedInAs(),
        [`GET ${url}`]: () => defaults,
      });
      const { user } = renderApp("/settings/files");

      const input = await screen.findByLabelText(label);
      await user.clear(input);
      await user.type(input, value);
      await user.click(screen.getByRole("button", { name: "Save changes" }));

      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAccessibleDescription(message);
      // The other field keeps its valid value and shows no message.
      expect(
        screen.getAllByRole("textbox").filter((box) => box.hasAttribute("aria-invalid")),
      ).toEqual([input]);
      expect(calls.some((call) => call.method === "PUT")).toBe(false);
    },
  );

  it("saves the values in bytes and confirms with a toast", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => ({
        ...defaults,
        sizeLimitBytes: 262_144_000,
        freeSpaceReserveBytes: 4.5 * GIB,
      }),
    });
    const { user } = renderApp("/settings/files");

    const sizeLimitInput = await screen.findByLabelText("Largest file");
    const reserveInput = screen.getByLabelText("Free-space reserve");
    await user.clear(sizeLimitInput);
    await user.type(sizeLimitInput, "250");
    await user.clear(reserveInput);
    await user.type(reserveInput, "4,5");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Upload limits saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      sizeLimitBytes: 262_144_000,
      freeSpaceReserveBytes: 4.5 * GIB,
    });
    expect(sizeLimitInput).toHaveValue("250");
    expect(reserveInput).toHaveValue("4.5");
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
    const { user } = renderApp("/settings/files");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Upload limits saved.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when the server refuses the values", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => defaults,
      [`PUT ${url}`]: () => problem(problemTypes.validationFailed, 400),
    });
    const { user } = renderApp("/settings/files");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("The server refused these values. Check them and try again."),
    ).toBeVisible();
  });

  it("warns when the reserve is at or above the free space now", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({ ...defaults, freeSpaceBytes: 3 * GIB }),
    });
    const { user } = renderApp("/settings/files");
    const warning = "Uploads will be refused until more space is free.";

    const reserveInput = await screen.findByLabelText("Free-space reserve");
    expect(screen.queryByText(warning)).toBeNull();

    await user.clear(reserveInput);
    await user.type(reserveInput, "3");
    expect(await screen.findByText(warning)).toBeVisible();

    await user.clear(reserveInput);
    await user.type(reserveInput, "2.9");
    await waitFor(() => {
      expect(screen.queryByText(warning)).toBeNull();
    });
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      [`GET ${url}`]: () => defaults,
    });
    renderApp("/settings/files");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(screen.queryByLabelText("Largest file")).toBeNull();
    expect(calls.some((call) => call.path === url)).toBe(false);
    expect(calls.some((call) => call.path === `${url}/storage-use`)).toBe(false);
  });
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const CLEO = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const GHOST = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";

const member = (overrides: Partial<Member>): Member => ({
  id: ANNA,
  username: "anna",
  displayName: "Anna",
  role: "parent",
  isAdmin: true,
  state: "active",
  colour: "orange",
  customColour: null,
  avatarUrl: null,
  birthday: null,
  ...overrides,
});

const members: Member[] = [
  member({}),
  member({
    id: CLEO,
    username: `removed:${CLEO}`,
    displayName: "Cleo",
    role: "child",
    isAdmin: false,
    state: "removed",
    colour: "blue",
  }),
];

/** Opens Settings › Files as an admin, the server answering the storage use as given. */
function showStorageUse(storageUse: () => StorageUse | Response) {
  stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${url}`]: () => defaults,
    [`GET ${url}/storage-use`]: storageUse,
  });
  renderApp("/settings/files", surfaces);
}

describe("Settings › Files › Storage use", () => {
  it("shows a table per module of each member's files and bytes, removed members marked", async () => {
    showStorageUse(() => ({
      modules: [
        {
          key: "chat",
          totalBytes: 3 * MIB + 2048 + 512,
          members: [
            { memberId: ANNA, bytes: 3 * MIB, fileCount: 4 },
            { memberId: CLEO, bytes: 2048, fileCount: 1 },
            { memberId: GHOST, bytes: 512, fileCount: 1 },
          ],
        },
      ],
    }));

    const table = await screen.findByRole("table", { name: "Chat" });
    const card = screen.getByRole("region", { name: "Storage use" });
    const rows = within(table)
      .getAllByRole("row")
      .map((row) => Array.from(row.children, (cell) => cell.textContent));
    expect(rows).toEqual([
      ["Member", "Files", "Size"],
      ["AAnna", "4", "3 MB"],
      ["CCleo (removed)", "1", "2 KB"],
      ["UUnknown member", "1", "512 B"],
    ]);
    expect(within(card).getByText("Total: 3 MB")).toBeVisible();
  });

  it("says when a module has no files yet", async () => {
    showStorageUse(() => ({ modules: [{ key: "chat", totalBytes: 0, members: [] }] }));

    const table = await screen.findByRole("table", { name: "Chat" });
    expect(within(table).getByText("No files yet")).toBeVisible();
    expect(screen.queryByText(/^Total:/)).toBeNull();
  });

  it("says when the storage use can't be loaded", async () => {
    showStorageUse(() => problem("/problems/internal", 500));

    expect(await screen.findByText("Couldn't load the storage use.")).toBeVisible();
    // The settings above still show.
    expect(screen.getByLabelText("Largest file")).toHaveValue("100");
  });
});
