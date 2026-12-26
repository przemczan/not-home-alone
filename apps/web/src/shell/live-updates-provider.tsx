import {
  membersChangedEvent,
  moduleSwitchedEvent,
  notificationsChangedEvent,
  permissionsChangedEvent,
  platformLiveEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createBrowserLiveUpdatesClient,
  type LiveUpdatesClientFactory,
} from "../api/live-updates-client.ts";
import { justSayItQueryKey } from "../api/just-say-it.ts";
import { membersQueryKey } from "../api/members.ts";
import { modulesQueryKey } from "../api/modules.ts";
import { notificationsQueryKey } from "../api/notifications.ts";
import { wakeOutboxSender } from "../api/offline/outbox-sender.ts";
import { sessionQueryKey, useSession } from "../api/session.ts";
import type { WebSurface } from "./surfaces.ts";

export interface LiveUpdatesProviderProps {
  /** The modules' web surfaces, whose `liveQueries` say what to subscribe to and invalidate. */
  readonly surfaces: readonly WebSurface[];
  /** Makes the tab's client; tests give a fake, so no socket opens. */
  readonly createClient?: LiveUpdatesClientFactory | undefined;
  readonly children?: ReactNode;
}

/** The event types the tab subscribes to: the platform's, then every surface's. */
export function liveEventTypes(surfaces: readonly WebSurface[]): readonly string[] {
  const types = [
    ...platformLiveEvents.map((definition) => definition.type),
    ...surfaces.flatMap((surface) => [
      ...Object.keys(surface.liveQueries ?? {}),
      ...Object.keys(surface.liveHandlers ?? {}),
    ]),
  ];
  return [...new Set(types)];
}

/**
 * Marks the queries an event makes out of date, so the screens showing them refetch, and drops
 * those of something gone for good that no screen shows. Data is never patched from an event: it
 * carries ids only (docs/live-updates/spec.md).
 */
function invalidateFor(
  queryClient: QueryClient,
  surfaces: readonly WebSurface[],
  event: LiveEvent,
): void {
  // A module switched, or the member's permission on it changed: its entry and its data may differ.
  const moduleChanged =
    event.type === moduleSwitchedEvent.type
      ? moduleSwitchedEvent.schema.safeParse(event)
      : event.type === permissionsChangedEvent.type
        ? permissionsChangedEvent.schema.safeParse(event)
        : undefined;
  if (moduleChanged?.success === true) {
    void queryClient.invalidateQueries({ queryKey: modulesQueryKey });
    void queryClient.invalidateQueries({ queryKey: justSayItQueryKey });
    void queryClient.invalidateQueries({ queryKey: [moduleChanged.data.moduleKey] });
  }
  // The list and the unread count leave out a module's notifications while it is off or the
  // member's permission on it is none, so either change may show or hide some.
  if (moduleChanged?.success === true || event.type === notificationsChangedEvent.type) {
    void queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
  }
  // Someone joined, left, or had their name, avatar, role or state changed.
  if (event.type === membersChangedEvent.type) {
    void queryClient.invalidateQueries({ queryKey: membersQueryKey });
  }
  for (const surface of surfaces) {
    for (const queryKey of surface.liveRemovedQueries?.[event.type]?.(event) ?? []) {
      queryClient.removeQueries({ queryKey, type: "inactive" });
    }
    for (const queryKey of surface.liveQueries?.[event.type]?.(event) ?? []) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }
}

/** Gives the event to the surfaces' `liveHandlers` of its type, for events that change no query. */
function handle(surfaces: readonly WebSurface[], event: LiveEvent): void {
  for (const surface of surfaces) surface.liveHandlers?.[event.type]?.(event);
}

/** Hears an event the tab received, after the queries it makes out of date are invalidated. */
export type LiveEventListener = (event: LiveEvent) => void;

/** Starts hearing one event type; the function it returns stops. */
type Listen = (type: string, listener: LiveEventListener) => () => void;

/** The screens' listeners, by event type: a screen that must act on an event's fields hears it. */
function liveEventListeners() {
  const byType = new Map<string, Set<LiveEventListener>>();
  const listen: Listen = (type, listener) => {
    const listeners = byType.get(type) ?? new Set();
    byType.set(type, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  function tell(event: LiveEvent): void {
    // A copy, so a listener that stops hearing, or a screen it unmounts, changes nothing mid-way.
    for (const listener of new Set(byType.get(event.type))) listener(event);
  }
  return { listen, tell };
}

/** Outside the provider no event arrives, so a listener hears nothing. */
const LiveEventContext = createContext<Listen>(() => () => undefined);

/**
 * Calls `listener` with each event of `type` the tab receives while the component is mounted, for a
 * screen that must act on the event itself, such as a note made private while it is open. The type
 * must be one a surface's `liveQueries` subscribes to. Queries still refetch through `liveQueries`.
 */
export function useLiveEvent(type: string, listener: LiveEventListener): void {
  const listen = use(LiveEventContext);
  const onEvent = useEffectEvent(listener);
  useEffect(
    () =>
      listen(type, (event) => {
        onEvent(event);
      }),
    [listen, type],
  );
}

/**
 * Keeps the tab's queries up to date while the member is signed in, through one live-updates
 * socket. It stops when they sign out, and when the server says the session ended it refetches
 * the session, so the guard leads them to sign in; signing in again starts it once more. On
 * stopping, each surface's `liveReset` forgets what its live handlers kept.
 */
export function LiveUpdatesProvider({
  surfaces,
  createClient = createBrowserLiveUpdatesClient,
  children,
}: LiveUpdatesProviderProps) {
  const queryClient = useQueryClient();
  const session = useSession();
  const signedIn = session.data?.signedIn === true;

  const [listeners] = useState(liveEventListeners);
  // One client for the tab's life, so after a sign-in again it resumes where it stopped. The
  // query client and the surfaces are fixed for the app's life, so the callbacks may keep them.
  const [client] = useState(() =>
    createClient({
      onEvent: (event) => {
        invalidateFor(queryClient, surfaces, event);
        handle(surfaces, event);
        listeners.tell(event);
      },
      onRefetchAll: () => {
        void queryClient.invalidateQueries();
      },
      onSessionEnded: () => {
        void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      },
      // Back in touch with the server: the shopping list's offline changes go now.
      onConnected: wakeOutboxSender,
    }),
  );

  const eventTypes = useMemo(() => liveEventTypes(surfaces), [surfaces]);
  useEffect(() => {
    client.subscribe(eventTypes);
  }, [client, eventTypes]);

  useEffect(() => {
    if (!signedIn) return undefined;
    client.start();
    return () => {
      client.stop();
      for (const surface of surfaces) surface.liveReset?.();
    };
  }, [client, signedIn, surfaces]);

  return <LiveEventContext value={listeners.listen}>{children}</LiveEventContext>;
}
