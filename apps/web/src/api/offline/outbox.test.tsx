import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { sessionQueryKey } from "../session.ts";
import { clearOfflineData } from "./clear-offline-data.ts";
import {
  addToOutbox,
  onAddedToOutbox,
  outboxEntries,
  removeFromOutbox,
  useOutboxCount,
  useOutboxEntries,
} from "./outbox.ts";
import { addEntry, editEntry, MEMBER_ID, OTHER_MEMBER_ID, otherTab, tickEntry } from "./testing.ts";

afterEach(async () => {
  await clearOfflineData();
});

function signedInClient(memberId: string): QueryClient {
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQueryKey, {
    signedIn: true,
    member: { id: memberId },
  });
  return queryClient;
}

function wrapperFor(queryClient: QueryClient) {
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("the outbox", () => {
  it("keeps a member's entries in the order they were made, each with its key", async () => {
    const add = addEntry({ name: "Eggs" });
    const tick = tickEntry(add.itemId);
    const edit = editEntry(add.itemId, { quantity: 6 });
    await addToOutbox(add);
    await addToOutbox(tick);
    await addToOutbox(edit);

    const entries = await outboxEntries(MEMBER_ID);
    expect(entries.map((entry) => entry.changeId)).toEqual([
      add.changeId,
      tick.changeId,
      edit.changeId,
    ]);
    expect(entries.every((entry) => typeof entry.key === "number")).toBe(true);
    expect(entries[0]).toMatchObject(add);
  });

  it("keeps each member's entries apart", async () => {
    await addToOutbox(addEntry({ name: "Mine" }));
    await addToOutbox(addEntry({ name: "Theirs" }, { memberId: OTHER_MEMBER_ID }));
    expect((await outboxEntries(MEMBER_ID)).map((entry) => entry.itemName)).toEqual(["Mine"]);
    expect((await outboxEntries(OTHER_MEMBER_ID)).map((entry) => entry.itemName)).toEqual([
      "Theirs",
    ]);
  });

  it("takes an entry out by its key", async () => {
    await addToOutbox(addEntry({ name: "Eggs" }));
    await addToOutbox(addEntry({ name: "Milk" }));
    const [first] = await outboxEntries(MEMBER_ID);
    await removeFromOutbox(first?.key ?? -1);
    expect((await outboxEntries(MEMBER_ID)).map((entry) => entry.itemName)).toEqual(["Milk"]);
  });

  it("tells its listeners of each entry put in", async () => {
    let heard = 0;
    const stop = onAddedToOutbox(() => {
      heard += 1;
    });
    await addToOutbox(addEntry({ name: "Eggs" }));
    stop();
    await addToOutbox(addEntry({ name: "Milk" }));
    expect(heard).toBe(1);
  });
});

describe("useOutboxEntries", () => {
  it("shows the signed-in member's entries as they change", async () => {
    await addToOutbox(addEntry({ name: "Theirs" }, { memberId: OTHER_MEMBER_ID }));
    const { result } = renderHook(
      () => ({ entries: useOutboxEntries(), count: useOutboxCount() }),
      {
        wrapper: wrapperFor(signedInClient(MEMBER_ID)),
      },
    );
    expect(result.current.count).toBe(0);

    await act(() => addToOutbox(addEntry({ name: "Eggs" })));
    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.itemName)).toEqual(["Eggs"]);
    });
    expect(result.current.count).toBe(1);

    const [entry] = result.current.entries;
    await act(() => removeFromOutbox(entry?.key ?? -1));
    await waitFor(() => {
      expect(result.current.count).toBe(0);
    });
  });

  it("shows nothing while signed out", async () => {
    await addToOutbox(addEntry({ name: "Eggs" }));
    const { result } = renderHook(() => useOutboxEntries(), {
      wrapper: wrapperFor(new QueryClient()),
    });
    expect(result.current).toEqual([]);
  });

  it("reads the outbox again when another tab changed it", async () => {
    const { result } = renderHook(() => useOutboxCount(), {
      wrapper: wrapperFor(signedInClient(MEMBER_ID)),
    });
    await waitFor(() => {
      expect(result.current).toBe(0);
    });
    // Another tab writes to the same database, then says so.
    const tab = otherTab();
    await addToOutboxQuietly();
    tab.tell({ type: "outbox-changed" });
    await waitFor(() => {
      expect(result.current).toBe(1);
    });
    tab.close();
  });
});

/** Writes an entry as another tab would, without this tab's mirror hearing of it. */
async function addToOutboxQuietly(): Promise<void> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("nha-offline");
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("open failed"));
    });
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction("outbox", "readwrite");
    transaction.objectStore("outbox").add(addEntry({ name: "From the other tab" }));
    transaction.addEventListener("complete", () => {
      resolve();
    });
    transaction.addEventListener("error", () => {
      reject(transaction.error ?? new Error("write failed"));
    });
  });
  database.close();
}
