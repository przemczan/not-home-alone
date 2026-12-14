import { QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { sessionQueryKey } from "../session.ts";
import { clearOfflineData, listenForClearingElsewhere } from "./clear-offline-data.ts";
import { inTransaction, settled, stores, type StoreName } from "./database.ts";
import { dropFromOutbox } from "./dropped.ts";
import { addToOutbox, outboxEntries } from "./outbox.ts";
import { listKey, listsKey } from "./query-keys.ts";
import { LIST_ID, MEMBER_ID, otherTab, tickEntry } from "./testing.ts";

function countOf(name: StoreName): Promise<number> {
  return inTransaction(name, "readonly", (transaction) =>
    settled(transaction.objectStore(name).count()),
  );
}

afterEach(async () => {
  await clearOfflineData();
});

describe("clearOfflineData", () => {
  it("empties the offline copy, the outbox and the dropped changes", async () => {
    await addToOutbox(tickEntry(crypto.randomUUID()));
    await addToOutbox(tickEntry(crypto.randomUUID()));
    const [first] = await outboxEntries(MEMBER_ID);
    if (first === undefined) throw new Error("The outbox is empty.");
    await dropFromOutbox(first, null, new Date());
    await inTransaction(stores.snapshots, "readwrite", (transaction) =>
      settled(
        transaction
          .objectStore(stores.snapshots)
          .put({ key: "query-cache", memberId: MEMBER_ID, state: { queries: [], mutations: [] } }),
      ),
    );

    await clearOfflineData();

    expect(
      await Promise.all([countOf("snapshots"), countOf("outbox"), countOf("dropped")]),
    ).toEqual([0, 0, 0]);
  });

  it("tells the other tabs", async () => {
    const tab = otherTab();

    await clearOfflineData();

    await waitFor(() => {
      expect(tab.heard).toContainEqual({ type: "cleared" });
    });
    tab.close();
  });
});

describe("a tab hearing another tab cleared", () => {
  it("forgets the shopping list and reads the session again", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(listsKey, { lists: [] });
    queryClient.setQueryData(listKey(LIST_ID), { list: {}, items: [] });
    queryClient.setQueryData(sessionQueryKey, { signedIn: true });
    queryClient.setQueryData(["instance"], { defaultLanguage: "en" });
    const stop = listenForClearingElsewhere(queryClient);
    const tab = otherTab();

    tab.tell({ type: "cleared" });

    await waitFor(() => {
      expect(queryClient.getQueryData(sessionQueryKey)).toBeUndefined();
    });
    expect(queryClient.getQueryData(listsKey)).toBeUndefined();
    expect(queryClient.getQueryData(listKey(LIST_ID))).toBeUndefined();
    expect(queryClient.getQueryData(["instance"])).toEqual({ defaultLanguage: "en" });
    stop();
    tab.close();
  });

  it("ignores anything else", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(listsKey, { lists: [] });
    const stop = listenForClearingElsewhere(queryClient);
    const tab = otherTab();

    tab.tell({ type: "outbox-changed" });
    tab.tell("cleared");
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(queryClient.getQueryData(listsKey)).toEqual({ lists: [] });
    stop();
    tab.close();
  });
});
