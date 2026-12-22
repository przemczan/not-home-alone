import type { Session } from "@nothomealone/contracts";
import { QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { instanceQueryKey } from "../instance.ts";
import { sessionQueryKey } from "../session.ts";
import { clearOfflineData } from "./clear-offline-data.ts";
import { inTransaction, settled, stores } from "./database.ts";
import { restoreOfflineCopy, startOfflineCopy } from "./offline-copy.ts";
import { addToOutbox, outboxEntries } from "./outbox.ts";
import { listKey, listsKey } from "./query-keys.ts";
import {
  LIST_ID,
  listDetails,
  MEMBER_ID,
  OTHER_MEMBER_ID,
  shoppingItem,
  shoppingList,
  tickEntry,
} from "./testing.ts";

function signedInAs(memberId: string): Session {
  return {
    signedIn: true,
    member: {
      id: memberId,
      username: "anna",
      displayName: "Anna",
      role: "parent",
      isAdmin: false,
      language: null,
      colour: "teal",
      customColour: null,
      avatarUrl: null,
      passwordChangeRequired: false,
      secondFactorEnrolmentRequired: false,
      recoveryCodesRequired: false,
    },
    sharedDevice: false,
    recentSignInUntil: "2026-12-13T10:00:00.000Z",
    family: { name: null, timeZone: "Europe/Warsaw" },
  };
}

let stops: (() => void)[] = [];

afterEach(async () => {
  for (const stop of stops) stop();
  stops = [];
  vi.unstubAllGlobals();
  await clearOfflineData();
});

/** Answers queries as the server would, through the query client, so the copy hears of them. */
async function answer(queryClient: QueryClient, queryKey: readonly unknown[], data: unknown) {
  await queryClient.fetchQuery({ queryKey, queryFn: () => Promise.resolve(data) });
}

function copyingClient(): QueryClient {
  const queryClient = new QueryClient();
  stops.push(startOfflineCopy(queryClient, { saveDelayMs: 0 }));
  return queryClient;
}

async function savedCopy(): Promise<Record<string, unknown> | undefined> {
  return inTransaction(stores.snapshots, "readonly", async (transaction) => {
    const copy: Record<string, unknown> | undefined = await settled(
      transaction.objectStore(stores.snapshots).get("query-cache"),
    );
    return copy;
  });
}

const milk = shoppingItem({ name: "Milk" });

/** Saves a copy for the member with their list, as a session online would have. */
async function saveCopyFor(memberId: string) {
  const queryClient = copyingClient();
  await answer(queryClient, sessionQueryKey, signedInAs(memberId));
  await answer(queryClient, instanceQueryKey, { defaultLanguage: "en" });
  await answer(queryClient, listKey(LIST_ID), listDetails([milk]));
  await waitFor(async () => {
    expect(await savedCopy()).toMatchObject({ memberId });
  });
}

describe("the offline copy", () => {
  it("saves the kept queries of the signed-in member, and restores them", async () => {
    await saveCopyFor(MEMBER_ID);

    const restored = new QueryClient();
    await expect(restoreOfflineCopy(restored)).resolves.toBe(true);
    expect(restored.getQueryData(listKey(LIST_ID))).toEqual(listDetails([milk]));
    expect(restored.getQueryData(instanceQueryKey)).toEqual({ defaultLanguage: "en" });
    expect(restored.getQueryData(sessionQueryKey)).toMatchObject({
      signedIn: true,
      member: { id: MEMBER_ID },
      // A saved copy never vouches for a recent sign-in.
      recentSignInUntil: new Date(0).toISOString(),
    });
    // Restored data is out of date, so it is read again online.
    expect(restored.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true);
  });

  it("keeps no other query", async () => {
    const queryClient = copyingClient();
    await answer(queryClient, sessionQueryKey, signedInAs(MEMBER_ID));
    await answer(queryClient, ["notes"], { notes: [] });
    await waitFor(async () => {
      expect(await savedCopy()).toBeDefined();
    });
    const restored = new QueryClient();
    await restoreOfflineCopy(restored);
    expect(restored.getQueryData(["notes"])).toBeUndefined();
  });

  it("saves nothing while signed out", async () => {
    const queryClient = copyingClient();
    await answer(queryClient, sessionQueryKey, {
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
    await answer(queryClient, instanceQueryKey, { defaultLanguage: "en" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await savedCopy()).toBeUndefined();
  });

  it("isn't restored into a client that knows another member", async () => {
    await saveCopyFor(MEMBER_ID);
    const restored = new QueryClient();
    restored.setQueryData(sessionQueryKey, signedInAs(OTHER_MEMBER_ID));
    await expect(restoreOfflineCopy(restored)).resolves.toBe(false);
    expect(restored.getQueryData(listKey(LIST_ID))).toBeUndefined();
  });

  it("isn't restored when its session is another member's than its own", async () => {
    await saveCopyFor(MEMBER_ID);
    const copy = await savedCopy();
    await inTransaction(stores.snapshots, "readwrite", (transaction) =>
      settled(
        transaction.objectStore(stores.snapshots).put({ ...copy, memberId: OTHER_MEMBER_ID }),
      ),
    );
    const restored = new QueryClient();
    await expect(restoreOfflineCopy(restored)).resolves.toBe(false);
    expect(restored.getQueryData(sessionQueryKey)).toBeUndefined();
  });

  it("answers false when there is no copy", async () => {
    await expect(restoreOfflineCopy(new QueryClient())).resolves.toBe(false);
  });

  it("fetches the pinned lists not yet cached", async () => {
    const pinned = shoppingList({ id: crypto.randomUUID(), pinned: true });
    const opened = shoppingList({ id: LIST_ID, pinned: true });
    const notPinned = shoppingList({ id: crypto.randomUUID() });
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      fetched.push(input);
      return Response.json(listDetails([]));
    });
    const queryClient = new QueryClient();
    // Opened before the copy starts, so it doesn't fetch the lists itself.
    queryClient.setQueryData(listKey(LIST_ID), listDetails([milk]));
    stops.push(startOfflineCopy(queryClient, { saveDelayMs: 0 }));

    await answer(queryClient, listsKey, { lists: [pinned, opened, notPinned] });

    await waitFor(() => {
      expect(fetched).toEqual([`/api/v1/shopping-list/lists/${pinned.id}`]);
    });
  });

  it("fetches the lists once a list is opened without them", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      fetched.push(input);
      return Response.json({ lists: [] });
    });
    const queryClient = copyingClient();

    await answer(queryClient, listKey(LIST_ID), listDetails([milk]));

    await waitFor(() => {
      expect(fetched).toEqual(["/api/v1/shopping-list/lists"]);
    });
  });

  it("deletes another member's records once someone else signs in", async () => {
    await addToOutbox(tickEntry(crypto.randomUUID(), "tick", { memberId: OTHER_MEMBER_ID }));
    await addToOutbox(tickEntry(crypto.randomUUID()));
    const queryClient = copyingClient();

    await answer(queryClient, sessionQueryKey, signedInAs(MEMBER_ID));

    await waitFor(async () => {
      expect(await outboxEntries(OTHER_MEMBER_ID)).toEqual([]);
    });
    expect(await outboxEntries(MEMBER_ID)).toHaveLength(1);
  });

  it("forgets the previous member's queries once someone else signs in, and never saves them", async () => {
    const queryClient = copyingClient();
    await answer(queryClient, sessionQueryKey, signedInAs(OTHER_MEMBER_ID));
    await answer(queryClient, instanceQueryKey, { defaultLanguage: "en" });
    await answer(queryClient, listKey(LIST_ID), listDetails([milk]));
    await answer(queryClient, ["notes"], { notes: [] });
    // Their session ended; the sign-in page then answers someone else's.
    await answer(queryClient, sessionQueryKey, {
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });

    await answer(queryClient, sessionQueryKey, signedInAs(MEMBER_ID));

    expect(queryClient.getQueryData(listKey(LIST_ID))).toBeUndefined();
    expect(queryClient.getQueryData(["notes"])).toBeUndefined();
    expect(queryClient.getQueryData(instanceQueryKey)).toEqual({ defaultLanguage: "en" });
    await waitFor(async () => {
      expect(await savedCopy()).toMatchObject({ memberId: MEMBER_ID });
    });
    const restored = new QueryClient();
    await restoreOfflineCopy(restored);
    expect(restored.getQueryData(listKey(LIST_ID))).toBeUndefined();
  });
});
