import {
  documentChangedEvent,
  documentHiddenEvent,
  problemTypes,
  type DocumentFile,
  type DocumentSummary,
  type FamilyDocument,
  type Member,
  type Permission,
} from "@nothomealone/contracts";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { documentsListQueryKey } from "./api/documents.ts";
import { documentsSurface } from "./surfaces/documents/documents-surface.tsx";
import {
  problem,
  renderApp,
  signedInAs,
  stubApi,
  type ApiCall,
  type ApiRoutes,
} from "./test-app.tsx";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T10:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const OLA = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const CAR = "5a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
const POLICY = "6b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e";
const SCAN = "7c2d3e4f-5a6b-4c7d-8e8f-9a0b1c2d3e4f";
const DOCUMENTS = "/api/v1/documents";
const ONE = `${DOCUMENTS}/${CAR}`;

const member = (id: string, displayName: string): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: "parent",
  isAdmin: false,
  state: "active",
  colour: "green",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const allActions = { edit: true, share: true, remind: true, makePrivate: true, delete: true };
const noActions = { edit: false, share: false, remind: false, makePrivate: false, delete: false };

const summary = (overrides: Partial<DocumentSummary> = {}): DocumentSummary => ({
  id: CAR,
  ownerId: ANNA,
  title: "Car inspection",
  category: "car",
  expiresOn: "2026-12-20",
  sharing: "private",
  chosenMemberIds: [],
  version: 3,
  createdAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-12-14T09:00:00.000Z",
  updatedBy: ANNA,
  actions: allActions,
  fileCount: 1,
  ...overrides,
});

const pdf = (id: string, name: string): DocumentFile => ({
  id,
  name,
  mediaType: "application/pdf",
  size: 84_000,
  addedBy: ANNA,
  downloadUrl: `${DOCUMENTS}/files/${id}`,
  thumbnailUrl: null,
  displayUrl: null,
  width: null,
  height: null,
});

function familyDocument(overrides: Partial<FamilyDocument> = {}): FamilyDocument {
  const { fileCount: _, ...fields } = summary();
  return {
    ...fields,
    note: "Garage on Long Street",
    reminders: ["1-week"],
    remindedMemberIds: [],
    files: [pdf(SCAN, "scan.pdf")],
    history: [],
    ...overrides,
  };
}

/** The family and the module; Ola's permission on Documents is none. */
function platform(permission: Permission = "edit", on = true): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "documents", on, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({
      members: [member(ANNA, "Anna"), member(BEN, "Ben"), member(OLA, "Ola")],
    }),
    [`GET ${DOCUMENTS}/members`]: () => ({
      members: [
        { memberId: ANNA, displayName: "Anna" },
        { memberId: BEN, displayName: "Ben" },
      ],
    }),
    [`GET ${DOCUMENTS}`]: () => ({ documents: [summary()] }),
  };
}

/** Opens the page of the document the fake server holds; `routes` stand in for any of its own. */
function openDocument(document: FamilyDocument, routes: ApiRoutes = {}) {
  const calls = stubApi({ ...platform(), [`GET ${ONE}`]: () => document, ...routes });
  return { calls, ...renderApp(`/documents/${CAR}`, [documentsSurface]) };
}

const bodyOf = (calls: readonly ApiCall[], method: string, path: string) =>
  calls.findLast((call) => call.method === method && call.path === path)?.body;

const UPLOADS = "/api/v1/uploads";
const uploadedId = (index: number) =>
  `c0ffee00-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

/** Upload endpoints that take every file whole; the nth one started becomes `uploadedId(n)`. */
function uploads(count: number): ApiRoutes {
  let started = 0;
  return {
    [`POST ${UPLOADS}`]: () =>
      new Response(null, {
        status: 201,
        headers: { Location: `${UPLOADS}/${String(started++)}` },
      }),
    ...Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `PATCH ${UPLOADS}/${String(index)}`,
        () => new Response(null, { status: 204, headers: { "Upload-File-Id": uploadedId(index) } }),
      ]),
    ),
  };
}

const picked = (name: string) => new File(["abcd"], name, { type: "application/pdf" });

describe("the list of documents", () => {
  it("groups them by what expires next, each row its document's link", async () => {
    stubApi({
      ...platform(),
      [`GET ${DOCUMENTS}`]: () => ({
        documents: [
          summary({ id: BEN, title: "Boiler service", expiresOn: "2026-12-10" }),
          summary(),
          summary({ id: POLICY, title: "Home policy", category: "insurance", expiresOn: null }),
          summary({ id: OLA, title: "Old passport", expiresOn: "2026-01-01", sharing: "family" }),
        ],
      }),
    });
    renderApp("/documents", [documentsSurface]);

    const soon = await screen.findByRole("list", { name: "Expiring soon" });
    const rows = within(soon).getAllByRole("link");
    expect(rows[0]).toHaveTextContent("Boiler service");
    expect(rows[1]).toHaveTextContent("Expires in 6 days");
    expect(rows[1]).toHaveAttribute("href", `/documents/${CAR}`);
    expect(screen.queryByRole("list", { name: "Later" })).toBeNull();
    expect(
      within(screen.getByRole("list", { name: "No date" })).getByText(/Insurance · 1 file/),
    ).toBeVisible();
    expect(
      within(screen.getByRole("list", { name: "Expired over a month ago" })).getByRole("link"),
    ).toHaveTextContent("Old passport");
  });

  it("searches within a category, and offers every category when nothing is found", async () => {
    const calls = stubApi({
      ...platform(),
      [`GET ${DOCUMENTS}`]: ({ query }) => ({
        documents: query.has("query") && query.has("category") ? [] : [summary()],
      }),
    });
    const { user } = renderApp("/documents", [documentsSurface]);

    await user.type(await screen.findByLabelText("Search documents"), "insp");
    await user.selectOptions(screen.getByLabelText("Category"), "Home");
    expect(
      await screen.findByText("No title, category or note in Home starts with “insp”."),
    ).toBeVisible();
    expect(calls.at(-1)?.query.toString()).toBe("query=insp&category=home");

    await user.click(screen.getByRole("button", { name: "Search every category" }));
    expect(await screen.findByRole("link", { name: /Car inspection/ })).toBeVisible();
  });

  it.each([
    { permission: "edit", title: "Add your first document", adds: 1 },
    { permission: "view", title: "Nothing shared with you yet", adds: 0 },
  ] as const)("is empty for a member with $permission", async ({ permission, title, adds }) => {
    stubApi({ ...platform(permission), [`GET ${DOCUMENTS}`]: () => ({ documents: [] }) });
    renderApp("/documents", [documentsSurface]);

    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.queryAllByRole("link", { name: "New document" })).toHaveLength(adds);
  });

  it.each([
    { state: "their permission none", routes: platform("none"), says: "This isn't open to you" },
    { state: "the module off", routes: platform("edit", false), says: "Documents is switched off" },
  ])("shows nothing, and asks for nothing, with $state", async ({ routes, says }) => {
    const calls = stubApi(routes);
    renderApp("/documents", [documentsSurface]);

    expect(await screen.findByText(says)).toBeVisible();
    expect(screen.queryByRole("link", { name: "Documents" })).toBeNull();
    expect(calls.filter((call) => call.path.startsWith(DOCUMENTS))).toEqual([]);
  });
});

describe("adding a document", () => {
  it("sends the files uploaded, names the one the server can't read, then opens the document", async () => {
    let refuse = true;
    const calls = stubApi({
      ...platform(),
      ...uploads(2),
      [`GET ${ONE}`]: () => familyDocument(),
      [`POST ${DOCUMENTS}`]: () => {
        if (!refuse) return Response.json(familyDocument(), { status: 201 });
        refuse = false;
        return problem(problemTypes.validationFailed, 422, {
          reasons: ["file-type-not-supported", uploadedId(1)],
        });
      },
    });
    const { user, router } = renderApp("/documents/new", [documentsSurface]);

    const dialog = within(await screen.findByRole("dialog", { name: "New document" }));
    await user.click(dialog.getByRole("button", { name: "Add the document" }));
    expect(dialog.getByText("Give it a title.")).toBeVisible();
    expect(dialog.getByText("Add at least one photo or PDF.")).toBeVisible();

    await user.type(dialog.getByRole("textbox", { name: "Title" }), "Car inspection");
    await user.upload(dialog.getByLabelText("Choose files to add"), [
      picked("scan.pdf"),
      picked("broken.pdf"),
    ]);
    await user.click(dialog.getByRole("button", { name: "1 year" }));
    const add = dialog.getByRole("button", { name: "Add the document" });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await user.click(add);

    const refused = (await dialog.findByText(/isn’t a photo or PDF we can read/)).closest("li");
    expect(refused).toHaveTextContent("broken.pdf");
    expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("Car inspection");

    await user.click(add);
    expect(await screen.findByRole("heading", { name: "Car inspection" })).toBeVisible();
    expect(bodyOf(calls, "POST", DOCUMENTS)).toEqual({
      title: "Car inspection",
      category: "other",
      note: "",
      expiresOn: "2027-12-14",
      fileIds: [uploadedId(0)],
    });

    await user.click(await screen.findByRole("button", { name: "Share" }));
    expect(await screen.findByRole("dialog", { name: "Who sees it" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(router.state.location.searchStr).toBe("");
    });
  });

  it("asks before it lets go of what was typed", async () => {
    stubApi(platform());
    const { user, router } = renderApp("/documents/new", [documentsSurface]);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Car");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await screen.findByRole("dialog", { name: "Leave without saving?" });
    await user.click(screen.getByRole("button", { name: "Go on editing" }));
    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue("Car");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Discard my changes" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/documents");
    });
  });
});

describe("a document's page", () => {
  it("shows a member with view everything about it, and nothing to change", async () => {
    openDocument(
      familyDocument({ ownerId: BEN, sharing: "family", actions: noActions }),
      platform("view"),
    );

    expect(await screen.findByRole("heading", { name: "Car inspection" })).toBeVisible();
    expect(screen.getByText("Garage on Long Street")).toBeVisible();
    expect(screen.getByText("1 week before")).toBeVisible();
    for (const name of ["Edit", "Renew", "Change who sees it", "Change the reminders"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it.each([
    { by: "another member", updatedBy: BEN, title: "Ben changed this document too" },
    {
      by: "nobody known",
      updatedBy: null,
      title: "This document was saved while you were editing",
    },
  ])("says when $by saved it meanwhile, and saves over it when asked", async (conflict) => {
    let current = familyDocument();
    const saves: unknown[] = [];
    const { user } = openDocument(current, {
      [`GET ${ONE}`]: () => current,
      [`PUT ${ONE}`]: ({ body }) => {
        saves.push(body);
        if (saves.length > 1) return familyDocument({ version: 5 });
        current = familyDocument({
          version: 4,
          updatedBy: conflict.updatedBy,
          expiresOn: "2027-06-01",
          note: "Their note",
          files: [pdf(POLICY, "first-page.pdf"), pdf(SCAN, "scan.pdf")],
        });
        return problem(problemTypes.documentChangedSince, 409, { reasons: ["4"] });
      },
    });

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const note = await screen.findByRole("textbox", { name: /^Note/ });
    await user.clear(note);
    await user.type(note, "My note");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const dialog = within(await screen.findByRole("dialog", { name: conflict.title }));
    expect(dialog.getByText("Their note")).toBeVisible();
    expect(dialog.getByText("My note")).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Save mine over it" }));

    expect(await screen.findByText("Changes saved")).toBeVisible();
    // The date and files they changed and this member didn't stay theirs, in their order.
    expect(saves[1]).toMatchObject({
      note: "My note",
      expiresOn: "2027-06-01",
      fileIds: [POLICY, SCAN],
      baseVersion: 4,
    });
  });

  it("marks a removed file as deleted for good, and offers Renew instead", async () => {
    const { user } = openDocument(familyDocument());

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Remove scan.pdf" }));
    expect(screen.getByText("Deleted for good when you save")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save and delete 1 file" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Renew instead" }));
    expect(await screen.findByRole("dialog", { name: "Renew Car inspection" })).toBeVisible();
  });

  it("renews it only until a later date, with new files", async () => {
    const { user, calls } = openDocument(familyDocument(), {
      ...uploads(1),
      [`POST ${ONE}/renewals`]: () =>
        Response.json(familyDocument({ version: 4, expiresOn: "2027-12-20" }), { status: 201 }),
    });

    await user.click(await screen.findByRole("button", { name: "Renew" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Renew Car inspection" }));
    await user.upload(dialog.getByLabelText("Choose files to add"), picked("new.pdf"));
    fireEvent.change(dialog.getByLabelText("New date"), { target: { value: "2026-12-20" } });
    const renew = dialog.getByRole("button", { name: "Renew" });
    await waitFor(() => {
      expect(renew).toBeEnabled();
    });
    await user.click(renew);
    expect(dialog.getByText(/^Pick a date after/)).toBeVisible();
    expect(bodyOf(calls, "POST", `${ONE}/renewals`)).toBeUndefined();

    fireEvent.change(dialog.getByLabelText("New date"), { target: { value: "2027-12-20" } });
    await user.click(renew);
    expect(await screen.findByText(/^Car inspection renewed until/)).toBeVisible();
    expect(bodyOf(calls, "POST", `${ONE}/renewals`)).toEqual({
      expiresOn: "2027-12-20",
      fileIds: [uploadedId(0)],
      baseVersion: 3,
    });
  });

  it("keeps a chosen member without access, and names who loses sight of it", async () => {
    const shared = familyDocument({ sharing: "chosen", chosenMemberIds: [BEN, OLA] });
    const { user, calls } = openDocument(shared, {
      [`PUT ${ONE}/sharing`]: () => shared,
      // Cleo may open Documents and isn't chosen yet.
      "GET /api/v1/members": () => ({
        members: [
          member(ANNA, "Anna"),
          member(BEN, "Ben"),
          member(OLA, "Ola"),
          member(POLICY, "Cleo"),
        ],
      }),
      [`GET ${DOCUMENTS}/members`]: () => ({
        members: [
          { memberId: ANNA, displayName: "Anna" },
          { memberId: BEN, displayName: "Ben" },
          { memberId: POLICY, displayName: "Cleo" },
        ],
      }),
    });

    await user.click(await screen.findByRole("button", { name: "Change who sees it" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Who sees it" }));
    expect(dialog.getByText("Can’t open Documents now")).toBeVisible();

    await user.click(dialog.getByRole("radio", { name: /^Private/ }));
    expect(dialog.getByText(/lose sight of it.*: Ben\./)).toBeVisible();

    await user.click(dialog.getByRole("radio", { name: /^Chosen members/ }));
    await user.click(dialog.getByRole("checkbox", { name: /Cleo/ }));
    await user.click(dialog.getByRole("button", { name: "Share with 3 people" }));
    await waitFor(() => {
      expect(bodyOf(calls, "PUT", `${ONE}/sharing`)).toEqual({
        sharing: "chosen",
        chosenMemberIds: [BEN, OLA, POLICY],
      });
    });
  });

  it("takes up to five reminders, and who else gets them", async () => {
    const shared = familyDocument({
      sharing: "family",
      reminders: ["on-the-day", "1-day", "3-days", "1-week"],
    });
    const { user, calls } = openDocument(shared, { [`PUT ${ONE}/reminders`]: () => shared });

    await user.click(await screen.findByRole("button", { name: "Change the reminders" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Reminders" }));
    await user.click(dialog.getByRole("button", { name: "1 month" }));
    await user.click(dialog.getByRole("button", { name: "6 months" }));
    expect(dialog.getByText(/^5 of 5 picked/)).toBeVisible();
    await user.click(dialog.getByRole("checkbox", { name: "Ben" }));
    await user.click(dialog.getByRole("button", { name: "Save reminders" }));
    await waitFor(() => {
      expect(bodyOf(calls, "PUT", `${ONE}/reminders`)).toEqual({
        reminders: ["on-the-day", "1-day", "3-days", "1-week", "1-month"],
        remindedMemberIds: [BEN],
      });
    });
  });

  it("deletes it once confirmed, and goes back to the list", async () => {
    const { user, router } = openDocument(familyDocument(), {
      [`DELETE ${ONE}`]: () => new Response(null, { status: 204 }),
    });

    await screen.findByRole("heading", { name: "Car inspection" });
    await user.click(within(screen.getByRole("main")).getByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete the document" }));
    expect(await screen.findByText("Car inspection deleted")).toBeVisible();
    expect(router.state.location.pathname).toBe("/documents");
  });

  it("follows live changes, and lets go of it once it is hidden from the member", async () => {
    let callbacks: LiveUpdatesCallbacks | undefined;
    const createClient: LiveUpdatesClientFactory = (given) => {
      callbacks = given;
      return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
    };
    const send = (type: string) => {
      act(() => {
        callbacks?.onEvent({
          type,
          documentId: CAR,
          occurredAt: "2026-12-14T10:00:00.000Z",
          sequence: 1,
        });
      });
    };
    let answer: unknown = familyDocument();
    stubApi({ ...platform(), [`GET ${ONE}`]: () => answer });
    const { user, queryClient } = renderApp("/documents", [documentsSurface], createClient);
    await user.click(await screen.findByRole("link", { name: /Car inspection/ }));
    await screen.findByText("Garage on Long Street");

    answer = familyDocument({ note: "New garage" });
    send(documentChangedEvent.type);
    expect(await screen.findByText("New garage")).toBeVisible();

    answer = problem(problemTypes.notFound, 404);
    send(documentHiddenEvent.type);
    expect(await screen.findByText("This document is no longer shared with you")).toBeVisible();
    expect(screen.queryByText("New garage")).toBeNull();
    // Nor does a list kept from before name it, while it is asked again.
    expect(queryClient.getQueriesData({ queryKey: documentsListQueryKey })).toEqual([]);
  });

  it("lets go of it once a member standing in for its owner leaves themselves out", async () => {
    let answer: unknown = familyDocument({
      ownerId: OLA,
      sharing: "chosen",
      chosenMemberIds: [ANNA, BEN],
    });
    const { user } = openDocument(familyDocument(), {
      [`GET ${ONE}`]: () => answer,
      [`PUT ${ONE}/sharing`]: () => {
        answer = problem(problemTypes.notFound, 404);
        return familyDocument({ ownerId: OLA, sharing: "chosen", chosenMemberIds: [BEN] });
      },
    });

    await user.click(await screen.findByRole("button", { name: "Change who sees it" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Who sees it" }));
    await user.click(dialog.getByRole("checkbox", { name: "You" }));
    await user.click(dialog.getByRole("button", { name: "Share with 1 person" }));
    expect(await screen.findByText("This document is no longer shared with you")).toBeVisible();
  });
});
