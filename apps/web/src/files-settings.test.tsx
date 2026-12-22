import {
  GIB,
  MIB,
  problemTypes,
  type FileSettings,
  type FilesFolder,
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

const folderUrl = `${url}/folder`;

const onDataFolder: FilesFolder = {
  inUse: "/var/lib/nothomealone",
  isDataFolder: true,
  wanted: null,
  accessNeeded: false,
  problem: null,
  freeSpaceBytes: 40 * GIB,
  installMethod: "script",
};

const folders: Readonly<Record<string, readonly string[]>> = {
  "/": ["bin", "mnt", "srv"],
  "/mnt/": ["backup", "family"],
  "/mnt/family/": [],
};

/** Opens Settings › Files as an admin, the server answering the files folder with the routes given. */
function showFilesFolder(filesFolder: FilesFolder, routes: Parameters<typeof stubApi>[0] = {}) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    [`GET ${url}`]: () => defaults,
    [`GET ${folderUrl}`]: () => filesFolder,
    [`GET ${folderUrl}/suggestions`]: (call) => {
      const path = call.query.get("path") ?? "";
      return { path, folders: folders[path] ?? [], truncated: false };
    },
    ...routes,
  });
  const app = renderApp("/settings/files");
  return { calls, ...app };
}

/** The Files folder section once loaded: its field shows only then. */
async function section() {
  await screen.findByRole("combobox", { name: "New folder" });
  return screen.getByRole("region", { name: "Files folder" });
}

describe("Settings › Files › Files folder", () => {
  it("shows the data folder in use, with no Use the data folder button", async () => {
    showFilesFolder(onDataFolder);

    const card = within(await section());
    expect(card.getByText("The data folder")).toBeVisible();
    expect(card.getByText("/var/lib/nothomealone")).toBeVisible();
    expect(card.getByText("40 GB")).toBeVisible();
    expect(card.queryByText("Next start")).toBeNull();
    expect(card.queryByRole("button", { name: "Use the data folder" })).toBeNull();
  });

  it("shows a pending folder and the command that gives the server access, on a script install", async () => {
    showFilesFolder({
      ...onDataFolder,
      wanted: "/mnt/family files",
      accessNeeded: true,
    });

    const card = within(await section());
    expect(card.getByText("/mnt/family files")).toBeVisible();
    expect(card.getByText("Applies at the next start")).toBeVisible();
    expect(card.getByText("Give the server access to this folder")).toBeVisible();
    expect(card.getByText("sudo nothomealone files-folder '/mnt/family files'")).toBeVisible();
    expect(card.getByRole("button", { name: "Use the data folder" })).toBeVisible();
  });

  it("shows the Compose mount, the owner and the restart, in a container", async () => {
    showFilesFolder({
      ...onDataFolder,
      installMethod: "container",
      wanted: "/files",
      accessNeeded: true,
    });

    const card = within(await section());
    expect(card.getByText("- /path/on/host:/files")).toBeVisible();
    expect(card.getByText("sudo chown 10001:10001 /path/on/host")).toBeVisible();
    expect(card.getByText("docker compose up -d")).toBeVisible();
    expect(card.queryByText(/Choose \/files as the folder here/)).toBeNull();
    expect(card.getByRole("combobox", { name: "New folder" })).toHaveAccessibleDescription(
      /choose \/files and mount a folder of the server there/,
    );
  });

  it("asks a container install to choose /files when another folder is pending", async () => {
    showFilesFolder({
      ...onDataFolder,
      installMethod: "container",
      wanted: "/data/files",
      accessNeeded: true,
    });

    const card = within(await section());
    expect(card.getByText("- /path/on/host:/data/files")).toBeVisible();
    expect(
      card.getByText("Choose /files as the folder here: nothing else in the container uses it."),
    ).toBeVisible();
  });

  it("explains why the last start couldn't move the files", async () => {
    showFilesFolder({
      ...onDataFolder,
      wanted: "/mnt/family",
      problem: "out-of-space",
    });

    const card = within(await section());
    expect(card.getByText("The files couldn't move at the last start")).toBeVisible();
    expect(
      card.getByText(
        "The folder's disk has too little room for the files. Free up space, or choose another disk.",
      ),
    ).toBeVisible();
  });

  it("completes the folder from the server's folders and saves it", async () => {
    const { calls, user } = showFilesFolder(onDataFolder, {
      [`PUT ${folderUrl}`]: () => ({ ...onDataFolder, wanted: "/mnt/family" }),
    });

    const card = within(await section());
    const input = card.getByRole("combobox", { name: "New folder" });
    await user.type(input, "/m");
    expect(await screen.findByRole("option", { name: "mnt/" })).toBeVisible();
    await user.keyboard("{Tab}");
    expect(input).toHaveValue("/mnt/");
    expect(await screen.findByRole("option", { name: "family/" })).toBeVisible();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(input).toHaveValue("/mnt/family/");
    expect(calls.some((call) => call.method === "PUT")).toBe(false);

    await user.click(card.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Files folder saved. The files move there at the next start."),
    ).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ folder: "/mnt/family" });
    expect(input).toHaveValue("");
    expect(card.getByText("/mnt/family")).toBeVisible();
    // Each folder is listed once; "/mnt/family/" only if the save didn't come first.
    const listed = calls
      .filter((call) => call.path === `${folderUrl}/suggestions`)
      .map((call) => call.query.get("path"));
    expect(listed.slice(0, 2)).toEqual(["/", "/mnt/"]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("asks for a folder before sending anything", async () => {
    const { calls, user } = showFilesFolder(onDataFolder);

    const card = within(await section());
    await user.click(card.getByRole("button", { name: "Save changes" }));

    expect(card.getByRole("combobox", { name: "New folder" })).toHaveAccessibleDescription(
      "Enter a folder.",
    );
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("shows each reason the server refuses the folder for", async () => {
    const { user } = showFilesFolder(onDataFolder, {
      [`PUT ${folderUrl}`]: () =>
        problem(problemTypes.filesFolderRefused, 422, {
          reasons: ["backup-target-disk", "not-empty"],
        }),
    });

    const card = within(await section());
    const input = card.getByRole("combobox", { name: "New folder" });
    await user.type(input, "/srv/backups");
    await user.click(card.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(input).toHaveAccessibleDescription(
        "This folder is on the backup disk. Choose a folder on another disk, so the backups survive if this disk fails. " +
          "This folder isn't empty. Choose an empty folder.",
      );
    });
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("moves the files back to the data folder", async () => {
    const { calls, user } = showFilesFolder(
      { ...onDataFolder, inUse: "/mnt/family", isDataFolder: false },
      {
        [`DELETE ${folderUrl}`]: () => ({
          ...onDataFolder,
          inUse: "/mnt/family",
          isDataFolder: false,
          wanted: "/var/lib/nothomealone",
        }),
      },
    );

    const card = within(await section());
    expect(card.getByText("/mnt/family")).toBeVisible();
    await user.click(card.getByRole("button", { name: "Use the data folder" }));

    expect(
      await screen.findByText("The files move back to the data folder at the next start."),
    ).toBeVisible();
    expect(calls.some((call) => call.method === "DELETE" && call.path === folderUrl)).toBe(true);
    expect(card.getByText("/var/lib/nothomealone")).toBeVisible();
  });

  it("cancels a pending move when the files are still in the data folder", async () => {
    const { user } = showFilesFolder(
      { ...onDataFolder, wanted: "/mnt/family" },
      { [`DELETE ${folderUrl}`]: () => onDataFolder },
    );

    const card = within(await section());
    await user.click(card.getByRole("button", { name: "Use the data folder" }));

    expect(await screen.findByText("Move cancelled. The files stay where they are.")).toBeVisible();
    expect(card.queryByText("/mnt/family")).toBeNull();
    expect(card.queryByRole("button", { name: "Use the data folder" })).toBeNull();
  });
});

const clearingUrl = "/api/v1/chat/history/clearing";

/** Opens Settings › Files as an admin with chat on or off, the clearing answered as given. */
function showClearChat(chatOn: boolean, routes: Parameters<typeof stubApi>[0] = {}) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "chat", on: chatOn, requires: [], permission: "edit" }],
    }),
    [`GET ${url}`]: () => defaults,
    [`GET ${url}/storage-use`]: () => ({ modules: [] }),
    ...routes,
  });
  const app = renderApp("/settings/files");
  return { calls, ...app };
}

describe("Settings › Files › Clear chat history", () => {
  it("measures old files, then clears them and says what it took", async () => {
    const size = {
      conversationCount: 0,
      messageCount: 2,
      fileCount: 120,
      bytes: Math.round(2.3 * GIB),
    };
    const { calls, user } = showClearChat(true, {
      [`GET ${clearingUrl}`]: () => size,
      [`POST ${clearingUrl}`]: () => size,
    });

    const card = within(await screen.findByRole("region", { name: "Clear chat history" }));
    expect(card.getByRole("radio", { name: /^Files older than 30 days/ })).toBeChecked();
    await user.click(card.getByRole("button", { name: "Clear chat history…" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Clear chat history?" }));
    expect(
      await dialog.findByText(
        "This deletes 120 files (2.3 GB) and 2 messages from messages older than 30 days, in every conversation, private rooms and direct messages included. The messages keep their text. This can't be undone.",
      ),
    ).toBeVisible();
    expect(calls.find((call) => call.path === clearingUrl)?.query.get("clearing")).toBe(
      "old-files",
    );
    const storageUseLoads = calls.filter((call) => call.path === `${url}/storage-use`).length;
    await user.click(dialog.getByRole("button", { name: "Clear chat history" }));

    expect(
      await screen.findByText("Chat history cleared: 120 files (2.3 GB) and 2 messages."),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ clearing: "old-files" });
    await waitFor(() => {
      expect(calls.filter((call) => call.path === `${url}/storage-use`).length).toBeGreaterThan(
        storageUseLoads,
      );
    });
  });

  it("asks for an explicit I understand before clearing everything, and offers nothing to clear when empty", async () => {
    const { user } = showClearChat(true, {
      [`GET ${clearingUrl}`]: (call) =>
        call.query.get("clearing") === "everything"
          ? { conversationCount: 3, messageCount: 15, fileCount: 0, bytes: 0 }
          : { conversationCount: 0, messageCount: 0, fileCount: 0, bytes: 0 },
    });

    const card = within(await screen.findByRole("region", { name: "Clear chat history" }));
    await user.click(card.getByRole("button", { name: "Clear chat history…" }));
    const empty = within(await screen.findByRole("dialog"));
    expect(
      await empty.findByText("Nothing to clear: no message older than 30 days has files."),
    ).toBeVisible();
    expect(empty.queryByRole("button", { name: "Clear chat history" })).toBeNull();
    await user.click(empty.getByRole("button", { name: "Cancel" }));

    await user.click(card.getByRole("radio", { name: /^Everything/ }));
    await user.click(card.getByRole("button", { name: "Clear chat history…" }));
    const dialog = within(await screen.findByRole("dialog"));
    const understand = await dialog.findByRole("checkbox", {
      name: "I understand this deletes every conversation",
    });
    const clear = dialog.getByRole("button", { name: "Clear chat history" });
    expect(clear).toBeDisabled();
    await user.click(understand);
    expect(clear).toBeEnabled();
  });

  it("is hidden while chat is off", async () => {
    const { calls } = showClearChat(false);

    expect(await screen.findByRole("region", { name: "Storage use" })).toBeVisible();
    expect(calls.some((call) => call.path === "/api/v1/modules")).toBe(true);
    expect(screen.queryByRole("region", { name: "Clear chat history" })).toBeNull();
  });
});
