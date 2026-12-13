import {
  shoppingListRoutes,
  signedInSessionSchema,
  type ShoppingList,
  type SignedInSession,
} from "@nothomealone/contracts";
import {
  dehydrate,
  hashKey,
  hydrate,
  type DehydratedState,
  type Query,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { callRoute } from "../client.ts";
import { instanceQueryKey } from "../instance.ts";
import { membersQueryKey } from "../members.ts";
import { modulesQueryKey } from "../modules.ts";
import { sessionQueryKey } from "../session.ts";
import { keepOnlyMemberData, listenForClearingElsewhere } from "./clear-offline-data.ts";
import { inTransaction, settled, stores } from "./database.ts";
import {
  categoryOrderKey,
  listKey,
  listQueriesKey,
  listsKey,
  shoppingListModuleKey,
  suggestionsKey,
} from "./query-keys.ts";

/**
 * The offline copy (docs/live-updates/spec.md › Offline shopping list): the queries the shopping
 * list needs to open without a signal, saved in IndexedDB for the signed-in member and put back in
 * the query client before the first render.
 */

/** The one record of the `snapshots` store that holds the copy. */
const COPY_KEY = "query-cache";

interface SavedCopy {
  readonly key: typeof COPY_KEY;
  /** The member the copy belongs to: the session saved in it is theirs. */
  readonly memberId: string;
  readonly state: DehydratedState;
}

/** How long after the last change the copy is saved, so a burst of answers saves once. */
const SAVE_DELAY_MS = 500;

/** How long a list opened but not pinned stays in the copy without being opened again. */
const OPENED_LIST_KEPT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The queries kept whole: the frame's (session, instance, modules), the members who added and
 * bought the items, and the shopping list's lists, category order and suggestions (which hold the
 * favourites). Each list's own query is kept too: see `isListQuery`.
 */
const keptHashes: ReadonlySet<string> = new Set(
  [
    sessionQueryKey,
    instanceQueryKey,
    modulesQueryKey,
    membersQueryKey,
    listsKey,
    categoryOrderKey,
    suggestionsKey,
  ].map((queryKey) => hashKey(queryKey)),
);

/** The list id of a list's own query, or undefined for any other query. */
function listIdOf(queryKey: QueryKey): string | undefined {
  const [module, kind, listId] = queryKey;
  const [listModule, listKind] = listQueriesKey;
  return module === listModule && kind === listKind && typeof listId === "string"
    ? listId
    : undefined;
}

function isKept(queryKey: QueryKey): boolean {
  return keptHashes.has(hashKey(queryKey)) || listIdOf(queryKey) !== undefined;
}

/**
 * The lists the member pinned, which are kept however long ago they were opened. A list query is
 * kept while pinned or opened in the last 30 days, so the copy doesn't grow for ever.
 */
function pinnedListIds(queryClient: QueryClient): ReadonlySet<string> {
  const lists = queryClient.getQueryData<{ lists: readonly ShoppingList[] }>(listsKey);
  return new Set(lists?.lists.filter((list) => list.pinned).map((list) => list.id));
}

function shouldSave(query: Query, pinned: ReadonlySet<string>, now: number): boolean {
  if (query.state.status !== "success" || !isKept(query.queryKey)) return false;
  const listId = listIdOf(query.queryKey);
  if (listId === undefined || pinned.has(listId)) return true;
  return now - query.state.dataUpdatedAt <= OPENED_LIST_KEPT_DAYS * DAY_MS;
}

/** The signed-in session, if the query client has one. */
function signedInSession(data: unknown): SignedInSession | undefined {
  const parsed = signedInSessionSchema.safeParse(data);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The session as the copy keeps it: what the frame renders. It holds no token (the session is a
 * cookie), and its recent sign-in is dropped, as a saved copy never vouches for one.
 */
function savedSessionData(data: unknown): unknown {
  const session = signedInSession(data);
  return session === undefined
    ? data
    : { ...session, recentSignInUntil: new Date(0).toISOString() };
}

async function saveCopy(queryClient: QueryClient): Promise<void> {
  // Signed out, or the session ended: the copy stays the last member's until they sign out.
  const session = signedInSession(queryClient.getQueryData(sessionQueryKey));
  if (session === undefined) return;
  const pinned = pinnedListIds(queryClient);
  const now = Date.now();
  const sessionHash = hashKey(sessionQueryKey);
  const state = dehydrate(queryClient, {
    shouldDehydrateQuery: (query) => shouldSave(query, pinned, now),
    shouldDehydrateMutation: () => false,
  });
  const copy: SavedCopy = {
    key: COPY_KEY,
    memberId: session.member.id,
    state: {
      ...state,
      queries: state.queries.map((query) =>
        query.queryHash === sessionHash
          ? { ...query, state: { ...query.state, data: savedSessionData(query.state.data) } }
          : query,
      ),
    },
  };
  await inTransaction(stores.snapshots, "readwrite", (transaction) =>
    settled(transaction.objectStore(stores.snapshots).put(copy)),
  );
}

async function readCopy(): Promise<SavedCopy | undefined> {
  return inTransaction(stores.snapshots, "readonly", async (transaction) => {
    const copy: SavedCopy | undefined = await settled(
      transaction.objectStore(stores.snapshots).get(COPY_KEY),
    );
    return copy;
  });
}

/** The member whose session the copy holds, if it holds a signed-in one. */
function sessionMemberOf(copy: SavedCopy): string | undefined {
  const sessionHash = hashKey(sessionQueryKey);
  const saved = copy.state.queries.find((query) => query.queryHash === sessionHash);
  return signedInSession(saved?.state.data)?.member.id;
}

/** Answers `promise`'s value, or undefined once `timeoutMs` passed first. */
async function within<T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> {
  let timer: number | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(() => {
      resolve(undefined);
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

export interface RestoreOptions {
  /** How long the first render may wait for IndexedDB; the copy is skipped after that. */
  readonly timeoutMs?: number;
}

/**
 * Puts the saved copy back in the query client, before the first render, so the shopping list
 * opens without a signal. Only a copy whose session is its own member's is restored, and only when
 * the query client knows no other member. Waits at most `timeoutMs`; answers whether it restored.
 * Everything restored counts as out of date, so it is read again wherever it is used online.
 */
export async function restoreOfflineCopy(
  queryClient: QueryClient,
  { timeoutMs = 300 }: RestoreOptions = {},
): Promise<boolean> {
  let copy: SavedCopy | undefined;
  try {
    copy = await within(readCopy(), timeoutMs);
  } catch (error) {
    // Without IndexedDB the app opens as it would without a copy.
    console.warn("The offline copy couldn't be read.", error);
    return false;
  }
  if (copy === undefined || sessionMemberOf(copy) !== copy.memberId) return false;
  const known = queryClient.getQueryData(sessionQueryKey);
  if (known !== undefined && signedInSession(known)?.member.id !== copy.memberId) return false;
  hydrate(queryClient, copy.state);
  await queryClient.invalidateQueries({ refetchType: "none" });
  return true;
}

/** Fetches a list the member pinned, so it is in the copy even if they never opened it here. */
function prefetchPinnedLists(queryClient: QueryClient): void {
  const lists = queryClient.getQueryData<{ lists: readonly ShoppingList[] }>(listsKey)?.lists ?? [];
  for (const list of lists) {
    if (!list.pinned || queryClient.getQueryData(listKey(list.id)) !== undefined) continue;
    void queryClient.prefetchQuery({
      queryKey: listKey(list.id),
      queryFn: () => callRoute(shoppingListRoutes.getShoppingList, { params: { listId: list.id } }),
    });
  }
}

/**
 * Fetches the lists once a list is opened without them, as from a link straight to the list, so
 * the lists screen and the pinned lists are in the copy too.
 */
function prefetchLists(queryClient: QueryClient): void {
  if (queryClient.getQueryData(listsKey) !== undefined) return;
  void queryClient.prefetchQuery({
    queryKey: listsKey,
    queryFn: () => callRoute(shoppingListRoutes.listShoppingLists),
  });
}

export interface OfflineCopyOptions {
  /** How long after the last change the copy is saved; tests give 0. */
  readonly saveDelayMs?: number;
}

/**
 * Forgets the queries that hold what the previous member could see, once another member's session
 * answers: an ended session leaves them in the query client, where the next save would put them in
 * the new member's copy.
 */
function forgetPreviousMember(queryClient: QueryClient): void {
  void queryClient.resetQueries({ queryKey: shoppingListModuleKey });
  void queryClient.resetQueries({ queryKey: membersQueryKey });
}

/**
 * Keeps the offline copy up to date for the app's life: saved shortly after each kept query is
 * answered or removed. It also fetches the lists and the pinned lists, deletes another member's
 * records and queries once someone else signs in, and forgets what another tab cleared. Answers the
 * function that stops it.
 */
export function startOfflineCopy(
  queryClient: QueryClient,
  { saveDelayMs = SAVE_DELAY_MS }: OfflineCopyOptions = {},
): () => void {
  // A list's query outlives its screen, so a list opened earlier is still there to save.
  queryClient.setQueryDefaults(listQueriesKey, { gcTime: Infinity });
  let saveTimer: number | undefined;
  /** The member whose records the database was last trimmed to. */
  let keptMember: string | undefined;
  /** The member whose data the query client holds, from the restored copy at first. */
  let shownMember = signedInSession(queryClient.getQueryData(sessionQueryKey))?.member.id;

  function saveSoon(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = undefined;
      saveCopy(queryClient).catch((error: unknown) => {
        console.warn("The offline copy couldn't be saved.", error);
      });
    }, saveDelayMs);
  }

  /** A kept query has new data, from the server or set by the app, as a sign-in sets the session. */
  function answered(queryKey: QueryKey, data: unknown): void {
    const hash = hashKey(queryKey);
    if (hash === hashKey(listsKey)) prefetchPinnedLists(queryClient);
    else if (listIdOf(queryKey) !== undefined) prefetchLists(queryClient);
    if (hash !== hashKey(sessionQueryKey)) return;
    const memberId = signedInSession(data)?.member.id;
    if (memberId === undefined) return;
    if (shownMember !== undefined && memberId !== shownMember) forgetPreviousMember(queryClient);
    shownMember = memberId;
    if (memberId !== keptMember) {
      keptMember = memberId;
      keepOnlyMemberData(memberId).catch((error: unknown) => {
        console.warn("Another member's offline records couldn't be deleted.", error);
      });
    }
  }

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (!isKept(event.query.queryKey)) return;
    if (event.type === "updated" && event.action.type === "success") {
      answered(event.query.queryKey, event.action.data);
      saveSoon();
    } else if (event.type === "removed") {
      saveSoon();
    }
  });
  const stopListening = listenForClearingElsewhere(queryClient);
  return () => {
    unsubscribe();
    stopListening();
    window.clearTimeout(saveTimer);
  };
}
