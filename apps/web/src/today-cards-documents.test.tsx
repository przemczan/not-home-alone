import type { DocumentSummary, Permission } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { documentsSurface } from "./surfaces/documents/documents-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T10:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BOILER = "5a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
const CAR = "6b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e";
const EXPIRING_SOON = "/api/v1/documents/expiring-soon";

const document = (overrides: Partial<DocumentSummary>): DocumentSummary => ({
  id: CAR,
  ownerId: ANNA,
  title: "Car inspection",
  category: "car",
  expiresOn: "2026-12-15",
  sharing: "family",
  chosenMemberIds: [],
  version: 1,
  createdAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-02T10:00:00.000Z",
  updatedBy: ANNA,
  actions: { edit: true, share: true, remind: true, makePrivate: true, delete: true },
  fileCount: 1,
  ...overrides,
});

function server(
  documents: readonly DocumentSummary[],
  total = documents.length,
  permission: Permission = "view",
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "documents", on: true, requires: [], permission }],
    }),
    [`GET ${EXPIRING_SOON}`]: () => ({ documents, total }),
  };
}

describe("Documents' Today card", () => {
  it("lists what expires soon, marks a private one, and counts the rest", async () => {
    stubApi(
      server(
        [
          document({ id: BOILER, title: "Boiler service", expiresOn: "2026-12-10" }),
          document({ sharing: "private" }),
        ],
        4,
      ),
    );
    renderApp("/", [documentsSurface]);

    const list = within(await screen.findByRole("list", { name: "Documents that expire soon" }));
    const [boiler, car] = list.getAllByRole("link");
    expect(boiler).toHaveAttribute("href", `/documents/${BOILER}`);
    expect(boiler).toHaveTextContent(/Boiler service.*Expired on/);
    expect(car).toHaveTextContent(/Car inspection.*Expires tomorrow/);
    expect(list.getAllByRole("img", { name: "Only you see it" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "2 more" })).toHaveAttribute("href", "/documents");
  });

  it("says when nothing expires soon", async () => {
    stubApi(server([]));
    renderApp("/", [documentsSurface]);

    expect(await screen.findByText("Nothing expires soon")).toBeVisible();
  });

  it("isn't there, and asks for nothing, for a member with none", async () => {
    const calls = stubApi(server([], 0, "none"));
    renderApp("/", [documentsSurface]);

    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => {
      expect(calls.some((call) => call.path === "/api/v1/modules")).toBe(true);
    });
    expect(screen.queryByRole("heading", { name: "Expiring soon" })).toBeNull();
    expect(calls.some((call) => call.path === EXPIRING_SOON)).toBe(false);
  });
});
