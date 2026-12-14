import {
  moduleSwitchedEvent,
  notificationsChangedEvent,
  permissionsChangedEvent,
  platformLiveEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createBrowserLiveUpdatesClient,
  type LiveUpdatesClientFactory,
} from "../api/live-updates-client.ts";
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
    ...surfaces.flatMap((surface) => Object.keys(surface.liveQueries ?? {})),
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
    void queryClient.invalidateQueries({ queryKey: [moduleChanged.data.moduleKey] });
  }
  // The list and the unread count leave out a module's notifications while it is off or the
  // member's permission on it is none, so either change may show or hide some.
  if (moduleChanged?.success === true || event.type === notificationsChangedEvent.type) {
    void queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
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

/**
 * Keeps the tab's queries up to date while the member is signed in, through one live-updates
 * socket. It stops when they sign out, and when the server says the session ended it refetches
 * the session, so the guard leads them to sign in; signing in again starts it once more.
 */
export function LiveUpdatesProvider({
  surfaces,
  createClient = createBrowserLiveUpdatesClient,
  children,
}: LiveUpdatesProviderProps) {
  const queryClient = useQueryClient();
  const session = useSession();
  const signedIn = session.data?.signedIn === true;

  // One client for the tab's life, so after a sign-in again it resumes where it stopped. The
  // query client and the surfaces are fixed for the app's life, so the callbacks may keep them.
  const [client] = useState(() =>
    createClient({
      onEvent: (event) => {
        invalidateFor(queryClient, surfaces, event);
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
    };
  }, [client, signedIn]);

  return children;
}
