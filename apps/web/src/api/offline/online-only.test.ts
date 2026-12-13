import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerUnreachable } from "../client.ts";
import { clearOfflineData } from "./clear-offline-data.ts";
import { whenOutboxEmpty } from "./online-only.ts";
import { startOutboxSender } from "./outbox-sender.ts";
import { addToOutbox, outboxEntries } from "./outbox.ts";
import { MEMBER_ID, shoppingItem, tickEntry } from "./testing.ts";

let stop: (() => void) | undefined;

function startSender() {
  stop = startOutboxSender({
    queryClient: new QueryClient(),
    memberId: MEMBER_ID,
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
  });
}

afterEach(async () => {
  stop?.();
  stop = undefined;
  vi.unstubAllGlobals();
  await clearOfflineData();
});

describe("whenOutboxEmpty", () => {
  it("runs the action only once the outbox is sent", async () => {
    const order: string[] = [];
    vi.stubGlobal("fetch", async () => {
      order.push("sent");
      return Response.json(shoppingItem());
    });
    startSender();
    await addToOutbox(tickEntry(crypto.randomUUID()));

    const answer = await whenOutboxEmpty(async () => {
      order.push("action");
      return "done";
    });

    expect(answer).toBe("done");
    expect(order).toEqual(["sent", "action"]);
    expect(await outboxEntries(MEMBER_ID)).toEqual([]);
  });

  it("counts a dropped change as sent", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json(
        { type: problemTypes.notFound, title: "Not found", status: 404 },
        { status: 404, headers: { "content-type": problemMediaType } },
      ),
    );
    startSender();
    await addToOutbox(tickEntry(crypto.randomUUID()));
    await expect(whenOutboxEmpty(() => Promise.resolve("done"))).resolves.toBe("done");
  });

  it("refuses when the server can't be reached, rather than wait", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    startSender();
    await addToOutbox(tickEntry(crypto.randomUUID()));
    const action = vi.fn<() => Promise<string>>(() => Promise.resolve("done"));

    await expect(whenOutboxEmpty(action)).rejects.toBeInstanceOf(ServerUnreachable);
    expect(action).not.toHaveBeenCalled();
  });

  it("runs at once while no sender runs", async () => {
    await expect(whenOutboxEmpty(() => Promise.resolve("done"))).resolves.toBe("done");
  });
});
