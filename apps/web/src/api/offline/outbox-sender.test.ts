import {
  problemMediaType,
  problemTypes,
  type ShoppingItem,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import { QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Timers } from "../live-updates-client.ts";
import { sessionQueryKey } from "../session.ts";
import { clearOfflineData } from "./clear-offline-data.ts";
import { inTransaction, memberRecords, settled, stores } from "./database.ts";
import type { DroppedChange } from "./dropped.ts";
import {
  FIRST_RETRY_MS,
  LONGEST_RETRY_MS,
  OutboxSender,
  startOutboxSender,
  wakeOutboxSender,
  type OutboxSenderOptions,
  type RunExclusively,
} from "./outbox-sender.ts";
import { addToOutbox, outboxEntries, type NewOutboxEntry } from "./outbox.ts";
import { listKey } from "./query-keys.ts";
import {
  addEntry,
  editEntry,
  LIST_ID,
  listDetails,
  MADE_AT,
  MEMBER_ID,
  shoppingItem,
  tickEntry,
} from "./testing.ts";

interface Request {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly body: unknown;
}

/** Stands in for the server: answers each request with the response `answer` gives. */
function stubServer(answer: (request: Request) => Response | Promise<Response>) {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const request: Request = {
      method: init.method ?? "GET",
      path: new URL(input, "http://localhost").pathname,
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    };
    requests.push(request);
    return answer(request);
  });
  return requests;
}

/** Answers every change with the item it names, as the server would. */
function answerWithItem(request: Request): Response {
  // An add answers 201, every other change 200.
  const status = request.method === "POST" ? 201 : 200;
  const itemId = request.path.split("/")[5] ?? crypto.randomUUID();
  const fromBody =
    typeof request.body === "object" && request.body !== null && "id" in request.body
      ? String(request.body.id)
      : undefined;
  return Response.json(shoppingItem({ id: fromBody ?? itemId }), { status });
}

function problemResponse(type: string, status: number): Response {
  return new Response(JSON.stringify({ type, title: "Problem", status }), {
    status,
    headers: { "content-type": problemMediaType },
  });
}

/** Timers whose waits run only when the test says. */
function manualTimers() {
  const waiting = new Map<number, { callback: () => void; delay: number }>();
  let next = 0;
  const timers: Timers = {
    setTimeout: (callback, delay) => {
      next += 1;
      waiting.set(next, { callback, delay });
      return next;
    },
    clearTimeout: (handle) => {
      waiting.delete(handle);
    },
  };
  return {
    timers,
    delays: () => [...waiting.values()].map((wait) => wait.delay),
    runAll: () => {
      const due = [...waiting.values()];
      waiting.clear();
      for (const wait of due) wait.callback();
    },
  };
}

const NOW = new Date("2026-12-14T10:00:00.000Z");

let stops: (() => void)[] = [];

function sender(options: Partial<OutboxSenderOptions> = {}) {
  const queryClient = options.queryClient ?? new QueryClient();
  const made = new OutboxSender({
    queryClient,
    memberId: MEMBER_ID,
    now: () => NOW,
    timers: manualTimers().timers,
    ...options,
  });
  stops.push(() => {
    made.stop();
  });
  return made;
}

async function putInOutbox(...entries: NewOutboxEntry[]) {
  for (const entry of entries) await addToOutbox(entry);
}

function droppedChanges(): Promise<DroppedChange[]> {
  return memberRecords<DroppedChange>(stores.dropped, MEMBER_ID);
}

afterEach(async () => {
  for (const stop of stops) stop();
  stops = [];
  vi.unstubAllGlobals();
  await clearOfflineData();
});

describe("the outbox sender", () => {
  it("sends each kind of entry through its route, in order, and empties the outbox", async () => {
    const requests = stubServer(answerWithItem);
    const add = addEntry({ name: "Eggs", quantity: 6 });
    const tick = tickEntry(add.itemId);
    const untick = tickEntry(add.itemId, "untick");
    const edit = editEntry(add.itemId, { note: "brown" });
    await putInOutbox(add, tick, untick, edit);

    await expect(sender().wake()).resolves.toBe("sent");

    expect(requests.map((request) => `${request.method} ${request.path}`)).toEqual([
      `POST /api/v1/shopping-list/lists/${LIST_ID}/items`,
      `PUT /api/v1/shopping-list/items/${add.itemId}/bought`,
      `DELETE /api/v1/shopping-list/items/${add.itemId}/bought`,
      `PATCH /api/v1/shopping-list/items/${add.itemId}`,
    ]);
    expect(requests[0]?.body).toEqual({ id: add.itemId, name: "Eggs", quantity: 6 });
    expect(requests[1]?.headers.get("idempotency-key")).toBe(tick.changeId);
    expect(requests[2]?.headers.get("idempotency-key")).toBe(untick.changeId);
    expect(requests[3]?.headers.get("idempotency-key")).toBe(edit.changeId);
    expect(requests[3]?.body).toEqual({ note: "brown" });
    expect(await outboxEntries(MEMBER_ID)).toEqual([]);
  });

  it("refetches the shopping list once the outbox is sent, and keeps each answer meanwhile", async () => {
    stubServer(answerWithItem);
    const queryClient = new QueryClient();
    queryClient.setQueryData(listKey(LIST_ID), listDetails([]));
    const add = addEntry({ name: "Eggs" });
    await putInOutbox(add);

    await sender({ queryClient }).wake();

    const details = queryClient.getQueryData<ShoppingListDetails>(listKey(LIST_ID));
    expect(details?.items.map((item: ShoppingItem) => item.id)).toEqual([add.itemId]);
    expect(queryClient.getQueryState(listKey(LIST_ID))?.isInvalidated).toBe(true);
  });

  it("refetches nothing when nothing waited", async () => {
    const requests = stubServer(answerWithItem);
    const queryClient = new QueryClient();
    queryClient.setQueryData(listKey(LIST_ID), listDetails([]));
    await expect(sender({ queryClient }).wake()).resolves.toBe("sent");
    expect(requests).toEqual([]);
    expect(queryClient.getQueryState(listKey(LIST_ID))?.isInvalidated).toBe(false);
  });

  it.each([
    [403, problemTypes.modulePermissionTooLow],
    [404, problemTypes.notFound],
    [409, problemTypes.listArchived],
  ])("drops an entry answered %i, and goes on with the next", async (status, type) => {
    const gone = tickEntry(crypto.randomUUID());
    const next = tickEntry(crypto.randomUUID());
    const requests = stubServer((request) =>
      request.path.includes(gone.itemId) ? problemResponse(type, status) : answerWithItem(request),
    );
    await putInOutbox(gone, next);

    await expect(sender().wake()).resolves.toBe("sent");

    expect(requests).toHaveLength(2);
    expect(await outboxEntries(MEMBER_ID)).toEqual([]);
    expect(await droppedChanges()).toEqual([
      expect.objectContaining({
        changeId: gone.changeId,
        kind: "tick",
        listId: LIST_ID,
        itemId: gone.itemId,
        itemName: "Milk",
        memberId: MEMBER_ID,
        problemType: type,
        droppedAt: NOW.toISOString(),
      }),
    ]);
  });

  it("drops the later changes of an item whose add was dropped, without sending them", async () => {
    const add = addEntry({ name: "Eggs" });
    const tick = tickEntry(add.itemId);
    const other = tickEntry(crypto.randomUUID());
    const requests = stubServer((request) =>
      request.method === "POST"
        ? problemResponse(problemTypes.listArchived, 409)
        : answerWithItem(request),
    );
    await putInOutbox(add, tick, other);

    await sender().wake();

    expect(requests.map((request) => request.method)).toEqual(["POST", "PUT"]);
    expect(requests[1]?.path).toContain(other.itemId);
    expect((await droppedChanges()).map((change) => [change.changeId, change.problemType])).toEqual(
      [
        [add.changeId, problemTypes.listArchived],
        [tick.changeId, problemTypes.listArchived],
      ],
    );
  });

  it("never sends an entry older than the server remembers, and drops it", async () => {
    const requests = stubServer(answerWithItem);
    const old = tickEntry(crypto.randomUUID(), "tick", { createdAt: "2026-11-13T09:59:59.000Z" });
    const recent = tickEntry(crypto.randomUUID(), "tick", { createdAt: MADE_AT });
    await putInOutbox(old, recent);

    await sender().wake();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.path).toContain(recent.itemId);
    expect(await droppedChanges()).toEqual([
      expect.objectContaining({ changeId: old.changeId, problemType: null }),
    ]);
  });

  it.each([
    ["no answer", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a server error", () => problemResponse(problemTypes.internalError, 500)],
    ["a busy server", () => problemResponse(problemTypes.serviceUnavailable, 503)],
  ])("keeps the entries on %s, and tries again later with a growing wait", async (_case, fail) => {
    let failing = true;
    const requests = stubServer((request) => (failing ? fail() : answerWithItem(request)));
    const clock = manualTimers();
    await putInOutbox(tickEntry(crypto.randomUUID()), tickEntry(crypto.randomUUID()));
    const outbox = sender({ timers: clock.timers });

    await expect(outbox.wake()).resolves.toBe("unreachable");
    expect(requests).toHaveLength(1);
    expect(await outboxEntries(MEMBER_ID)).toHaveLength(2);
    expect(await droppedChanges()).toEqual([]);
    expect(clock.delays()).toEqual([FIRST_RETRY_MS]);

    clock.runAll();
    await waitFor(() => {
      expect(clock.delays()).toEqual([FIRST_RETRY_MS * 2]);
    });

    failing = false;
    clock.runAll();
    await waitFor(async () => {
      expect(await outboxEntries(MEMBER_ID)).toEqual([]);
    });
    expect(clock.delays()).toEqual([]);
  });

  it("waits at most a minute between tries", async () => {
    stubServer(() => Promise.reject(new TypeError("Failed to fetch")));
    const clock = manualTimers();
    await putInOutbox(tickEntry(crypto.randomUUID()));
    const outbox = sender({ timers: clock.timers });
    for (let attempt = 0; attempt < 8; attempt += 1) await outbox.wake();
    expect(clock.delays()).toEqual([LONGEST_RETRY_MS]);
  });

  it("keeps the outbox when the session ended, and doesn't try again by itself", async () => {
    const requests = stubServer(() => problemResponse(problemTypes.signInRequired, 401));
    const clock = manualTimers();
    await putInOutbox(tickEntry(crypto.randomUUID()), tickEntry(crypto.randomUUID()));

    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionQueryKey, { signedIn: true });

    await expect(sender({ queryClient, timers: clock.timers }).wake()).resolves.toBe("held");

    expect(requests).toHaveLength(1);
    expect(await outboxEntries(MEMBER_ID)).toHaveLength(2);
    expect(await droppedChanges()).toEqual([]);
    expect(clock.delays()).toEqual([]);
    // The session is read again, which leads the member to sign in.
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true);
  });

  it("sends nothing of another member's", async () => {
    const requests = stubServer(answerWithItem);
    await putInOutbox(tickEntry(crypto.randomUUID(), "tick", { memberId: crypto.randomUUID() }));
    await sender().wake();
    expect(requests).toEqual([]);
  });

  it("sends from one tab at a time", async () => {
    let inFlight = 0;
    let mostInFlight = 0;
    const requests = stubServer(async (request) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return answerWithItem(request);
    });
    // One lock for both, as the browser's Web Lock is one for every tab.
    let held = Promise.resolve();
    const exclusively: RunExclusively = (run) => {
      const result = held.then(run);
      held = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    };
    await putInOutbox(tickEntry(crypto.randomUUID()), tickEntry(crypto.randomUUID()));

    await Promise.all([sender({ exclusively }).wake(), sender({ exclusively }).wake()]);

    expect(mostInFlight).toBe(1);
    expect(requests).toHaveLength(2);
  });

  it("sends an entry as soon as it is put in, and on a wake", async () => {
    const requests = stubServer(answerWithItem);
    const stop = startOutboxSender({
      queryClient: new QueryClient(),
      memberId: MEMBER_ID,
      now: () => NOW,
      timers: manualTimers().timers,
    });
    stops.push(stop);

    await addToOutbox(tickEntry(crypto.randomUUID()));
    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });

    wakeOutboxSender();
    await waitFor(async () => {
      expect(await outboxEntries(MEMBER_ID)).toEqual([]);
    });
  });

  it("sends when the page is back online", async () => {
    let online = false;
    const requests = stubServer((request) =>
      online ? answerWithItem(request) : Promise.reject(new TypeError("Failed to fetch")),
    );
    await putInOutbox(tickEntry(crypto.randomUUID()));
    const stop = startOutboxSender({
      queryClient: new QueryClient(),
      memberId: MEMBER_ID,
      now: () => NOW,
      timers: manualTimers().timers,
    });
    stops.push(stop);
    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });

    online = true;
    window.dispatchEvent(new Event("online"));
    await waitFor(async () => {
      expect(await outboxEntries(MEMBER_ID)).toEqual([]);
    });
  });

  it("sends nothing once stopped", async () => {
    const requests = stubServer(answerWithItem);
    await putInOutbox(tickEntry(crypto.randomUUID()));
    const outbox = sender();
    outbox.stop();
    await expect(outbox.wake()).resolves.toBe("stopped");
    expect(requests).toEqual([]);
  });
});

describe("the dropped changes", () => {
  it("are never in the outbox at the same time", async () => {
    stubServer(() => problemResponse(problemTypes.notFound, 404));
    await putInOutbox(tickEntry(crypto.randomUUID()));
    await sender().wake();
    const counts = await inTransaction([stores.outbox, stores.dropped], "readonly", (transaction) =>
      Promise.all([
        settled(transaction.objectStore(stores.outbox).count()),
        settled(transaction.objectStore(stores.dropped).count()),
      ]),
    );
    expect(counts).toEqual([0, 1]);
  });
});
