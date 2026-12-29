import type { LiveEvent, Session } from "@nothomealone/contracts";
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
  type QueryKey,
} from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureSurface } from "../../test/fixture-surface.tsx";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "../api/live-updates-client.ts";
import { membersQueryKey } from "../api/members.ts";
import { modulesQueryKey } from "../api/modules.ts";
import { sessionQueryKey } from "../api/session.ts";
import { liveEventTypes, LiveUpdatesProvider, useLiveEvent } from "./live-updates-provider.tsx";
import type { WebSurface } from "./surfaces.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

const OCCURRED_AT = "2026-12-12T10:00:00.000Z";

const signedOut = (): Session => ({
  signedIn: false,
  needsSetup: false,
  secondFactorPending: null,
});

const signedInAs = (): Session => ({
  signedIn: true,
  member: {
    id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    language: null,
    colour: "teal",
    customColour: null,
    avatarUrl: null,
    passwordChangeRequired: false,
    secondFactorEnrolmentRequired: false,
    recoveryCodesRequired: false,
  },
  sharedDevice: false,
  recentSignInUntil: OCCURRED_AT,
  family: { name: null, timeZone: "Europe/Warsaw" },
});

/** Stands in for the server, which answers only the session. */
function stubSession(session: () => Session): void {
  vi.stubGlobal("fetch", async () => Response.json(session()));
}

/** A surface whose note events make the note and the list out of date. */
const notesSurface: WebSurface = {
  key: "notes",
  navLabelKey: "notes:name",
  navIcon: "notebook-pen",
  routes: () => [],
  liveQueries: {
    "notes.note-changed": (event) => [
      ["notes", "list"],
      ["notes", "note", event["noteId"]],
    ],
  },
};

/** A fake client that records what the provider asks of it and lets the test play the server. */
function fakeClient() {
  const record = {
    starts: 0,
    stops: 0,
    running: false,
    subscriptions: [] as (readonly string[])[],
    callbacks: undefined as LiveUpdatesCallbacks | undefined,
  };
  const createClient: LiveUpdatesClientFactory = (callbacks) => {
    record.callbacks = callbacks;
    return {
      start: () => {
        record.starts += 1;
        record.running = true;
      },
      stop: () => {
        record.stops += 1;
        record.running = false;
      },
      subscribe: (events) => {
        record.subscriptions.push(events);
      },
    };
  };
  function server(): LiveUpdatesCallbacks {
    if (record.callbacks === undefined) throw new Error("No client was made.");
    return record.callbacks;
  }
  return { record, createClient, server };
}

/** Records the note-changed events it hears, and whether the note's query was invalidated by then. */
function NoteChangedListener({
  queryClient,
  heard,
}: {
  readonly queryClient: QueryClient;
  readonly heard: string[];
}) {
  useLiveEvent("notes.note-changed", (event) => {
    const queryKey = ["notes", "note", event["noteId"]];
    heard.push(
      `${String(event["noteId"])} ${invalidated(queryClient, queryKey) ? "invalidated" : "stale"}`,
    );
  });
  return <p>Listening</p>;
}

/** Renders the provider with a fresh cache, the session the fake server answers, and seeded data. */
function renderProvider(
  session: () => Session,
  surfaces: readonly WebSurface[] = [notesSurface],
  page: (queryClient: QueryClient) => ReactNode = () => <p>Page</p>,
) {
  stubSession(session);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  const seeded: readonly QueryKey[] = [
    modulesQueryKey,
    ["notes", "list"],
    ["notes", "note", "n1"],
    ["notes", "note", "n2"],
    ["other-module"],
    ["notifications", "list"],
    ["notifications", "unread-count"],
    membersQueryKey,
  ];
  for (const key of seeded) queryClient.setQueryData(key, { seeded: key });
  const client = fakeClient();
  const tree = (children: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <LiveUpdatesProvider surfaces={surfaces} createClient={client.createClient}>
        {children}
      </LiveUpdatesProvider>
    </QueryClientProvider>
  );
  const view = render(tree(page(queryClient)));
  /** Shows another page under the same provider, which keeps running. */
  function showPage(children: ReactNode): void {
    view.rerender(tree(children));
  }
  return { queryClient, view, showPage, ...client };
}

function invalidated(queryClient: QueryClient, key: QueryKey): boolean | undefined {
  return queryClient.getQueryState(key)?.isInvalidated;
}

const noteChanged = (noteId: string): LiveEvent => ({
  type: "notes.note-changed",
  occurredAt: OCCURRED_AT,
  sequence: 7,
  noteId,
});

const noteDeleted = (noteId: string): LiveEvent => ({
  type: "notes.note-deleted",
  occurredAt: OCCURRED_AT,
  sequence: 9,
  noteId,
});

describe("liveEventTypes", () => {
  it("names the platform's types, then every surface's", () => {
    expect(liveEventTypes([fixtureSurface, notesSurface])).toEqual([
      "module-switched",
      "permissions-changed",
      "notifications-changed",
      "members-changed",
      "bar-changed",
      "fixture-notes.note-added",
      "notes.note-changed",
    ]);
  });
});

describe("LiveUpdatesProvider", () => {
  it("runs the client only while the member is signed in", async () => {
    let session = signedOut();
    const { queryClient, view, record } = renderProvider(() => session);

    await waitFor(() => {
      expect(queryClient.getQueryState(sessionQueryKey)?.status).toBe("success");
    });
    expect(record.starts).toBe(0);
    expect(record.subscriptions.at(-1)).toEqual(liveEventTypes([notesSurface]));

    session = signedInAs();
    await act(() => queryClient.invalidateQueries({ queryKey: sessionQueryKey }));
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    session = signedOut();
    await act(() => queryClient.invalidateQueries({ queryKey: sessionQueryKey }));
    await waitFor(() => {
      expect(record.running).toBe(false);
    });

    session = signedInAs();
    await act(() => queryClient.invalidateQueries({ queryKey: sessionQueryKey }));
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    view.unmount();
    expect(record.running).toBe(false);
  });

  it("invalidates exactly the queries the surface maps an event to", async () => {
    const { queryClient, record, server } = renderProvider(() => signedInAs());
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    act(() => {
      server().onEvent(noteChanged("n1"));
    });

    expect(invalidated(queryClient, ["notes", "list"])).toBe(true);
    expect(invalidated(queryClient, ["notes", "note", "n1"])).toBe(true);
    expect(invalidated(queryClient, ["notes", "note", "n2"])).toBe(false);
    expect(invalidated(queryClient, ["other-module"])).toBe(false);
    expect(invalidated(queryClient, modulesQueryKey)).toBe(false);
    expect(invalidated(queryClient, sessionQueryKey)).toBe(false);
    expect(invalidated(queryClient, ["notifications", "list"])).toBe(false);
  });

  it("tells a screen's listener each event of its type, after invalidating", async () => {
    const heard: string[] = [];
    const { record, server, showPage } = renderProvider(
      () => signedInAs(),
      [notesSurface],
      (queryClient) => <NoteChangedListener queryClient={queryClient} heard={heard} />,
    );
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    act(() => {
      server().onEvent(noteChanged("n1"));
      server().onEvent({ type: "notifications-changed", occurredAt: OCCURRED_AT, sequence: 8 });
      server().onEvent(noteChanged("n2"));
    });

    expect(heard).toEqual(["n1 invalidated", "n2 invalidated"]);

    // Unmounted, the listener hears nothing more, while the provider keeps running.
    showPage(<p>Page</p>);
    expect(screen.queryByText("Listening")).toBeNull();
    act(() => {
      server().onEvent(noteChanged("n1"));
    });
    expect(record.running).toBe(true);
    expect(heard).toHaveLength(2);
  });

  it("subscribes to a surface's handled types and calls the handler after invalidating", async () => {
    const handled: string[] = [];
    let queryClientOfPage: QueryClient | undefined;
    const typingSurface: WebSurface = {
      ...notesSurface,
      liveHandlers: {
        "notes.note-typing": (event) => {
          handled.push(`typing ${String(event["noteId"])}`);
        },
        "notes.note-changed": (event) => {
          const queryKey = ["notes", "note", event["noteId"]];
          const state =
            queryClientOfPage !== undefined && invalidated(queryClientOfPage, queryKey) === true
              ? "invalidated"
              : "stale";
          handled.push(`changed ${String(event["noteId"])} ${state}`);
        },
      },
    };
    const { queryClient, record, server } = renderProvider(() => signedInAs(), [typingSurface]);
    queryClientOfPage = queryClient;
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    expect(record.subscriptions.at(-1)).toContain("notes.note-typing");
    act(() => {
      server().onEvent({ type: "notes.note-typing", occurredAt: OCCURRED_AT, noteId: "n1" });
      server().onEvent(noteChanged("n2"));
    });

    expect(handled).toEqual(["typing n1", "changed n2 invalidated"]);
    expect(invalidated(queryClient, ["notes", "note", "n1"])).toBe(false);
  });

  it("resets the surfaces' handled state when the member signs out", async () => {
    let session = signedInAs();
    const liveReset = vi.fn<() => void>();
    const { queryClient, record } = renderProvider(() => session, [{ ...notesSurface, liveReset }]);
    await waitFor(() => {
      expect(record.running).toBe(true);
    });
    expect(liveReset).not.toHaveBeenCalled();

    session = signedOut();
    await act(() => queryClient.invalidateQueries({ queryKey: sessionQueryKey }));
    await waitFor(() => {
      expect(record.running).toBe(false);
    });
    expect(liveReset).toHaveBeenCalledTimes(1);
  });

  it("invalidates the notifications and their unread count on notifications-changed", async () => {
    const { queryClient, record, server } = renderProvider(() => signedInAs());
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    act(() => {
      server().onEvent({ type: "notifications-changed", occurredAt: OCCURRED_AT, sequence: 4 });
    });

    expect(invalidated(queryClient, ["notifications", "list"])).toBe(true);
    expect(invalidated(queryClient, ["notifications", "unread-count"])).toBe(true);
    expect(invalidated(queryClient, ["notes", "list"])).toBe(false);
    expect(invalidated(queryClient, modulesQueryKey)).toBe(false);
  });

  it("invalidates the family's members on members-changed", async () => {
    const { queryClient, record, server } = renderProvider(() => signedInAs());
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    act(() => {
      server().onEvent({ type: "members-changed", occurredAt: OCCURRED_AT, sequence: 4 });
    });

    expect(invalidated(queryClient, membersQueryKey)).toBe(true);
    expect(invalidated(queryClient, ["notifications", "list"])).toBe(false);
    expect(invalidated(queryClient, modulesQueryKey)).toBe(false);
  });

  it("drops the queries of something gone that no screen shows, and refetches one shown", async () => {
    const notesWithDeletes: WebSurface = {
      ...notesSurface,
      liveQueries: { "notes.note-deleted": (event) => [["notes", "note", event["noteId"]]] },
      liveRemovedQueries: { "notes.note-deleted": (event) => [["notes", "note", event["noteId"]]] },
    };
    const { queryClient, record, server } = renderProvider(() => signedInAs(), [notesWithDeletes]);
    await waitFor(() => {
      expect(record.running).toBe(true);
    });
    const shown = new QueryObserver(queryClient, {
      queryKey: ["notes", "note", "n2"],
      queryFn: () => ({ seeded: "again" }),
      staleTime: Infinity,
    });
    const stopShowing = shown.subscribe(() => undefined);

    act(() => {
      server().onEvent(noteDeleted("n1"));
      server().onEvent(noteDeleted("n2"));
    });

    expect(queryClient.getQueryState(["notes", "note", "n1"])).toBeUndefined();
    // Shown, it stays for its screen, which refetches it and finds it gone itself.
    await waitFor(() => {
      expect(queryClient.getQueryData(["notes", "note", "n2"])).toEqual({ seeded: "again" });
    });
    expect(queryClient.getQueryState(["notes", "list"])).toBeDefined();
    stopShowing();
  });

  it("never patches the cached data, which stays as it was until refetched", async () => {
    const { queryClient, record, server } = renderProvider(() => signedInAs());
    await waitFor(() => {
      expect(record.running).toBe(true);
    });
    const before = queryClient.getQueryData(["notes", "list"]);
    const setQueryData = vi.spyOn(queryClient, "setQueryData");
    const setQueriesData = vi.spyOn(queryClient, "setQueriesData");

    act(() => {
      server().onEvent(noteChanged("n1"));
      server().onEvent({
        type: "module-switched",
        occurredAt: OCCURRED_AT,
        sequence: 8,
        moduleKey: "notes",
        on: false,
      });
      server().onRefetchAll();
    });

    expect(setQueryData).not.toHaveBeenCalled();
    expect(setQueriesData).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["notes", "list"])).toBe(before);
  });

  it("invalidates every query when the missed events can't be replayed", async () => {
    const { queryClient, record, server } = renderProvider(() => signedInAs());
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    act(() => {
      server().onRefetchAll();
    });

    // The session's query, which is on screen, refetches at once; the rest wait for their screens.
    for (const query of queryClient.getQueryCache().findAll({ type: "inactive" })) {
      expect(query.state.isInvalidated, JSON.stringify(query.queryKey)).toBe(true);
    }
    expect(queryClient.getQueryCache().findAll({ type: "inactive" })).toHaveLength(8);
  });

  it.each([
    {
      type: "module-switched",
      occurredAt: OCCURRED_AT,
      sequence: 3,
      moduleKey: "notes",
      on: false,
    },
    { type: "permissions-changed", occurredAt: OCCURRED_AT, sequence: 3, moduleKey: "notes" },
  ])(
    "invalidates the modules, the module's queries and the notifications on $type",
    async (event) => {
      const { queryClient, record, server } = renderProvider(() => signedInAs());
      await waitFor(() => {
        expect(record.running).toBe(true);
      });

      act(() => {
        server().onEvent(event);
      });

      expect(invalidated(queryClient, modulesQueryKey)).toBe(true);
      expect(invalidated(queryClient, ["notes", "list"])).toBe(true);
      expect(invalidated(queryClient, ["notes", "note", "n2"])).toBe(true);
      expect(invalidated(queryClient, ["notifications", "list"])).toBe(true);
      expect(invalidated(queryClient, ["notifications", "unread-count"])).toBe(true);
      expect(invalidated(queryClient, ["other-module"])).toBe(false);
    },
  );

  it("refetches the session when the server says it ended, and starts again on sign-in", async () => {
    let session = signedInAs();
    const { queryClient, record, server } = renderProvider(() => session);
    await waitFor(() => {
      expect(record.running).toBe(true);
    });

    session = signedOut();
    // The client stops itself on a session-ended close, then reports it.
    record.running = false;
    act(() => {
      server().onSessionEnded();
    });

    await waitFor(() => {
      expect(queryClient.getQueryData(sessionQueryKey)).toEqual(signedOut());
    });
    const startsBefore = record.starts;

    session = signedInAs();
    await act(() => queryClient.invalidateQueries({ queryKey: sessionQueryKey }));
    await waitFor(() => {
      expect(record.running).toBe(true);
    });
    expect(record.starts).toBe(startsBefore + 1);
  });
});
