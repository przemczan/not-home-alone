import {
  APPLIED_CHANGE_RETENTION_DAYS,
  problemTypes,
  shoppingListRoutes,
  type ShoppingItem,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import type { QueryClient } from "@tanstack/react-query";
import { ApiProblem, callRoute, ServerUnreachable } from "../client.ts";
import type { Timers } from "../live-updates-client.ts";
import { sessionQueryKey } from "../session.ts";
import { dropFromOutbox } from "./dropped.ts";
import { onAddedToOutbox, outboxEntries, removeFromOutbox, type OutboxEntry } from "./outbox.ts";
import { listKey, shoppingListModuleKey } from "./query-keys.ts";

/**
 * How a pass over the outbox ended:
 * - `sent`: the outbox is empty, every entry applied or dropped;
 * - `unreachable`: no answer, or the server failed; the rest waits for a retry;
 * - `held`: the member's session can't send now (it ended, say); the rest waits, kept, until the
 *   sender starts again;
 * - `stopped`: the sender was stopped meanwhile.
 */
export type SendOutcome = "sent" | "unreachable" | "held" | "stopped";

/** Runs `run` while no other tab runs its own, as one Web Lock; given up when `signal` aborts. */
export type RunExclusively = <T>(run: () => Promise<T>, signal: AbortSignal) => Promise<T>;

export interface OutboxSenderOptions {
  readonly queryClient: QueryClient;
  /** The signed-in member, whose entries alone are sent. */
  readonly memberId: string;
  /** The clock entries are aged by; tests give a fake. */
  readonly now?: (() => Date) | undefined;
  /** The timers retries wait with; tests give fakes. */
  readonly timers?: Timers | undefined;
  /** One sender at a time across the tabs; the browser's Web Locks by default. */
  readonly exclusively?: RunExclusively | undefined;
}

const LOCK_NAME = "nha-offline-outbox";

/** The first retry's wait after no answer, doubled each time up to the longest. */
export const FIRST_RETRY_MS = 1000;
export const LONGEST_RETRY_MS = 60_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Problems about the member's session or the module rather than the change: the entry stays, to be
 * sent once the member signed in again, changed their password or the module is back on.
 */
const holdingProblems: ReadonlySet<string> = new Set([
  problemTypes.signInRequired,
  problemTypes.passwordChangeRequired,
  problemTypes.recentSignInRequired,
  problemTypes.secondFactorEnrolmentRequired,
  problemTypes.moduleSwitchedOff,
]);

/** Statuses that say "later", not "never". */
const RETRY_STATUSES: ReadonlySet<number> = new Set([408, 429]);

type Verdict = "drop" | "hold" | "retry";

/**
 * What to do with an entry the server didn't apply. A change that no longer applies (its item gone,
 * its list archived or another's, edit lost, or a request it can never take) is dropped and shown;
 * everything else waits.
 */
function verdictOn(error: unknown): Verdict {
  if (!(error instanceof ApiProblem)) return "retry";
  if (error.status === 401 || holdingProblems.has(error.problem.type)) return "hold";
  if (error.status >= 500 || RETRY_STATUSES.has(error.status)) return "retry";
  return "drop";
}

/** The browser's Web Locks, or none where it lacks them: a tab then sends without one. */
const browserExclusively: RunExclusively = async (run, signal) => {
  if (!("locks" in navigator)) return run();
  return await navigator.locks.request(LOCK_NAME, { signal }, () => run());
};

const browserTimers: Timers = {
  setTimeout: (callback, delay) => window.setTimeout(callback, delay),
  clearTimeout: (handle) => {
    window.clearTimeout(handle);
  },
};

/** Sends one entry through the item's normal route; answers the item as the server has it now. */
function send(entry: OutboxEntry): Promise<ShoppingItem> {
  if (entry.kind === "add") {
    return callRoute(shoppingListRoutes.addShoppingItem, {
      params: { listId: entry.listId },
      body: { id: entry.itemId, ...entry.fields },
    });
  }
  const params = { itemId: entry.itemId };
  const headers = { "idempotency-key": entry.changeId };
  if (entry.kind === "edit") {
    return callRoute(shoppingListRoutes.editShoppingItem, { params, headers, body: entry.fields });
  }
  const route =
    entry.kind === "tick"
      ? shoppingListRoutes.tickShoppingItem
      : shoppingListRoutes.untickShoppingItem;
  return callRoute(route, { params, headers });
}

/**
 * Puts the server's answer in the cached list, so the item doesn't fall back to its old state
 * between leaving the outbox and the refetch that follows the last entry.
 */
function keepAnswer(queryClient: QueryClient, listId: string, item: ShoppingItem): void {
  queryClient.setQueryData<ShoppingListDetails>(listKey(listId), (details) => {
    if (details === undefined) return details;
    const known = details.items.some((candidate) => candidate.id === item.id);
    const items = known
      ? details.items.map((candidate) => (candidate.id === item.id ? item : candidate))
      : [...details.items, item];
    return { ...details, items };
  });
}

/** The ids of items whose add was dropped, with why: their later changes can't apply either. */
type DroppedAdds = Map<string, string | null>;

/**
 * Sends one member's outbox in order through the normal routes (docs/live-updates/spec.md ›
 * Offline shopping list), one tab at a time.
 */
export class OutboxSender {
  readonly #queryClient: QueryClient;
  readonly #memberId: string;
  readonly #now: () => Date;
  readonly #timers: Timers;
  readonly #exclusively: RunExclusively;
  readonly #abort = new AbortController();
  #stopped = false;
  #running: Promise<SendOutcome> | undefined;
  #queued: Promise<SendOutcome> | undefined;
  #retryTimer: number | undefined;
  /** Retries in a row since the last pass that sent everything; it sets the next wait. */
  #retries = 0;
  #stopListening: (() => void) | undefined;

  constructor(options: OutboxSenderOptions) {
    this.#queryClient = options.queryClient;
    this.#memberId = options.memberId;
    this.#now = options.now ?? (() => new Date());
    this.#timers = options.timers ?? browserTimers;
    this.#exclusively = options.exclusively ?? browserExclusively;
  }

  /** Listens for the moments to send, and sends what waits now. */
  start(): void {
    const wake = () => {
      void this.wake();
    };
    const wakeIfShown = () => {
      if (document.visibilityState === "visible") wake();
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wakeIfShown);
    const stopHearingAdds = onAddedToOutbox(wake);
    this.#stopListening = () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wakeIfShown);
      stopHearingAdds();
    };
    wake();
  }

  /** Stops for good: no new pass starts, and the one running ends before its next entry. */
  stop(): void {
    this.#stopped = true;
    this.#abort.abort();
    this.#cancelRetry();
    this.#stopListening?.();
    this.#stopListening = undefined;
  }

  /** Sends now: answers how the next whole pass ended, after any pass already running. */
  wake(): Promise<SendOutcome> {
    if (this.#stopped) return Promise.resolve("stopped");
    const running = this.#running;
    if (running === undefined) {
      const pass = this.#pass().finally(() => {
        if (this.#running === pass) this.#running = undefined;
      });
      this.#running = pass;
      return pass;
    }
    // An entry put in while a pass runs may come after its last read: one more pass follows.
    this.#queued ??= running.then(() => {
      this.#queued = undefined;
      return this.wake();
    });
    return this.#queued;
  }

  async #pass(): Promise<SendOutcome> {
    this.#cancelRetry();
    // Offline there is nothing to try; the `online` event wakes the sender.
    if (!navigator.onLine) return "unreachable";
    let outcome: SendOutcome;
    try {
      outcome = await this.#exclusively(() => this.#sendAll(), this.#abort.signal);
    } catch (error) {
      if (this.#stopped) return "stopped";
      // The database failed, most likely: try again later rather than lose anything.
      console.warn("The outbox couldn't be sent.", error);
      outcome = "unreachable";
    }
    if (outcome === "sent") this.#retries = 0;
    if (outcome === "unreachable" && !this.#stopped) this.#scheduleRetry();
    return outcome;
  }

  /** Sends every entry, reading the outbox again until it is empty. */
  async #sendAll(): Promise<SendOutcome> {
    const droppedAdds: DroppedAdds = new Map();
    let handledAny = false;
    let outcome: SendOutcome = "sent";
    for (;;) {
      const entries = await outboxEntries(this.#memberId);
      if (entries.length === 0) break;
      handledAny = true;
      outcome = await this.#sendEntries(entries, droppedAdds);
      if (outcome !== "sent") break;
    }
    // The spec's refetch, once the lists hold what was sent; items dropped show as they are too.
    // Not waited for, so an online-only action waiting on the outbox goes at once.
    if (outcome === "sent" && handledAny) {
      void this.#queryClient.invalidateQueries({ queryKey: shoppingListModuleKey });
    }
    // The session ended or must change first: reading it again leads the member where they must go.
    if (outcome === "held") void this.#queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    return outcome;
  }

  async #sendEntries(
    entries: readonly OutboxEntry[],
    droppedAdds: DroppedAdds,
  ): Promise<SendOutcome> {
    for (const entry of entries) {
      if (this.#stopped) return "stopped";
      const outcome = await this.#sendEntry(entry, droppedAdds);
      if (outcome !== "sent") return outcome;
    }
    return "sent";
  }

  /** Sends, or drops, one entry; a dropped one never holds up the next. */
  async #sendEntry(entry: OutboxEntry, droppedAdds: DroppedAdds): Promise<SendOutcome> {
    const { key } = entry;
    if (key === undefined) throw new TypeError("An outbox entry read from the store has its key.");
    const addDropped = droppedAdds.get(entry.itemId);
    if (addDropped !== undefined) {
      await dropFromOutbox(entry, addDropped, this.#now());
      return "sent";
    }
    if (this.#isTooOld(entry)) {
      await this.#drop(entry, null, droppedAdds);
      return "sent";
    }
    try {
      const item = await send(entry);
      keepAnswer(this.#queryClient, entry.listId, item);
      await removeFromOutbox(key);
      return "sent";
    } catch (error) {
      const verdict = verdictOn(error);
      if (verdict === "hold") return "held";
      if (verdict === "retry") {
        // No answer or a failing server is expected offline; anything else is worth a look.
        if (!(error instanceof ServerUnreachable || error instanceof ApiProblem)) {
          console.warn("An outbox entry failed unexpectedly.", error);
        }
        return "unreachable";
      }
      const problemType = error instanceof ApiProblem ? error.problem.type : null;
      await this.#drop(entry, problemType, droppedAdds);
      return "sent";
    }
  }

  async #drop(
    entry: OutboxEntry,
    problemType: string | null,
    droppedAdds: DroppedAdds,
  ): Promise<void> {
    await dropFromOutbox(entry, problemType, this.#now());
    if (entry.kind === "add") droppedAdds.set(entry.itemId, problemType);
  }

  /** Older than the server remembers applied changes: a repeat could apply twice, so never sent. */
  #isTooOld(entry: OutboxEntry): boolean {
    const age = this.#now().getTime() - Date.parse(entry.createdAt);
    return age > APPLIED_CHANGE_RETENTION_DAYS * DAY_MS;
  }

  #scheduleRetry(): void {
    const delay = Math.min(FIRST_RETRY_MS * 2 ** this.#retries, LONGEST_RETRY_MS);
    this.#retries += 1;
    this.#retryTimer = this.#timers.setTimeout(() => {
      this.#retryTimer = undefined;
      void this.wake();
    }, delay);
  }

  #cancelRetry(): void {
    if (this.#retryTimer === undefined) return;
    this.#timers.clearTimeout(this.#retryTimer);
    this.#retryTimer = undefined;
  }
}

let current: OutboxSender | undefined;

/**
 * Starts sending the member's outbox: now, when the page comes back online or is shown again, when
 * a change is put in the outbox, on `wakeOutboxSender()`, and after a failed pass with a backoff.
 * Answers the function that stops it. One sender runs per tab; starting another stops the first.
 */
export function startOutboxSender(options: OutboxSenderOptions): () => void {
  current?.stop();
  const sender = new OutboxSender(options);
  current = sender;
  sender.start();
  return () => {
    sender.stop();
    if (current === sender) current = undefined;
  };
}

/** Sends what waits now, as when the live-updates socket is back; nothing while none runs. */
export function wakeOutboxSender(): void {
  void current?.wake();
}

/** Sends what waits now and answers how it ended; undefined while no sender runs (signed out). */
export function sendOutboxNow(): Promise<SendOutcome | undefined> {
  return current === undefined ? Promise.resolve(undefined) : current.wake();
}

/** Stops the tab's sender, as once another tab cleared the stores on signing out. */
export function stopOutboxSender(): void {
  current?.stop();
  current = undefined;
}
