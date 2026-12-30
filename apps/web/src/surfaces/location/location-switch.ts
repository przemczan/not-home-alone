import type {
  ConnectionsChoice,
  LocationSharing,
  LocationState,
  Member,
  Reminder,
  ReminderNotWorkingReason,
  TemporaryShare,
} from "@nothomealone/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  locationConnectionsQueryKey,
  locationRemindersQueryKey,
  locationSharingQueryKey,
  MAX_TIMER_MS,
  useLocationReminders,
  useLocationSharing,
  useOwnConnectionsChoice,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";

/** What needs the member's location beside the people who see them. */
export interface LocationUses {
  /** The reminders about themselves that need it. */
  readonly reminders: number;
  /** Whether integrations are told, once it is on. */
  readonly integrations: boolean;
}

/** The member's own location: the switch, and what it is used for (location 0012). */
export interface OwnLocation {
  readonly viewerId: string;
  readonly sharing: LocationSharing;
  readonly state: LocationState;
  /** When the pause ends; null unless paused. */
  readonly pausedUntil: string | null;
  /** A Child whose Parent decides: always on, with no switch. */
  readonly withoutControl: boolean;
  /** The members who may be named: with access to Location, and not the member. */
  readonly others: readonly Member[];
  /** Those of them chosen under "Who sees you". */
  readonly chosen: readonly Member[];
  /** Each "Share for a while" that hasn't ended. */
  readonly temporaryShares: readonly TemporaryShare[];
  /** Whoever sees the member while it is on, once each: chosen, or for a while. */
  readonly seeingIds: readonly string[];
  readonly uses: LocationUses;
  /** The same for whether anyone sees the member: an older yes to integrations needs someone to. */
  readonly usesWhen: (someoneSees: boolean) => LocationUses;
  readonly now: Date;
  readonly namesOf: (ids: readonly string[]) => string[];
}

/** Reasons that turning location on, or the phone, doesn't change: such a reminder needs nothing. */
const needsNoLocation: ReadonlySet<ReminderNotWorkingReason> = new Set([
  "place-deleted",
  "no-place-of-the-kind",
  "view-only",
]);

function needsLocation({ group, notWorking }: Reminder): boolean {
  return group !== "came" && (notWorking === null || !needsNoLocation.has(notWorking.reason));
}

/** Whether a yes also covers times when nobody sees the member; an older one doesn't. */
export function coversNobody(choice: ConnectionsChoice): boolean {
  return choice.whileNobodySees ?? choice.withoutSharing;
}

/** Whether integrations are told something of the member while their location is on. */
function integrationsTold(choice: ConnectionsChoice | undefined, someoneSees: boolean): boolean {
  return (
    choice !== undefined &&
    choice.mayKnow &&
    choice.connections.length > 0 &&
    choice.places.length > 0 &&
    (coversNobody(choice) || someoneSees)
  );
}

/** The key of the words for what is used, in the groups of `locationSwitch`. */
export function usesKey({
  reminders,
  integrations,
}: LocationUses): "both" | "reminders" | "integrations" | undefined {
  if (reminders > 0) return integrations ? "both" : "reminders";
  return integrations ? "integrations" : undefined;
}

/**
 * Renders again when the member's pause or one of their temporary shares ends, and reads the
 * settings again then, as the server drops what ended.
 */
export function useNow(sharing: LocationSharing | undefined): Date {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const ends = [
    sharing?.pausedUntil ?? null,
    ...(sharing?.temporaryShares ?? []).map((share) => share.until),
  ].flatMap((end) => (end === null ? [] : [new Date(end).getTime()]));
  const next = Math.min(...ends.filter((end) => end > now.getTime()));
  useEffect(() => {
    if (!Number.isFinite(next)) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A timer capped short of the end sets the next itself: `next` is unchanged, so this effect
    // wouldn't run again.
    const wait = () => {
      const left = next - Date.now();
      timer = setTimeout(
        left > MAX_TIMER_MS
          ? wait
          : () => {
              setNow(new Date());
              void queryClient.invalidateQueries({ queryKey: locationSharingQueryKey });
              void queryClient.invalidateQueries({ queryKey: locationRemindersQueryKey });
              void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
            },
        Math.min(left, MAX_TIMER_MS),
      );
    };
    wait();
    return () => {
      clearTimeout(timer);
    };
  }, [next, queryClient]);
  return now;
}

/**
 * The member's own location, or undefined until their settings and the family are loaded. What
 * uses it counts as nothing while the reminders or the integrations choice aren't loaded.
 */
export function useOwnLocation(): OwnLocation | undefined {
  const session = useSession();
  const members = useMembers().data?.members;
  const sharing = useLocationSharing().data;
  const reminders = useLocationReminders().data?.reminders ?? [];
  const choice = useOwnConnectionsChoice().data;
  const now = useNow(sharing);
  if (session.data?.signedIn !== true || members === undefined || sharing === undefined) {
    return undefined;
  }

  const viewer = session.data.member;
  const withoutControl = viewer.role === "child" && sharing.decidesOwnLocation !== true;
  const pausedUntil =
    !withoutControl &&
    !sharing.stopped &&
    sharing.pausedUntil !== null &&
    new Date(sharing.pausedUntil) > now
      ? sharing.pausedUntil
      : null;
  // A pause that just ended is on again before the server is asked.
  let state: LocationState = "on";
  if (!withoutControl) {
    if ((sharing.location ?? (sharing.stopped ? "off" : "on")) === "off") state = "off";
    else if (pausedUntil !== null) state = "paused";
  }

  const withAccess = new Set(sharing.membersWithAccess);
  const others = members.filter(
    (member) => member.id !== viewer.id && member.state !== "removed" && withAccess.has(member.id),
  );
  const chosen = others.filter((member) => sharing.shareWith.includes(member.id));
  const temporaryShares = sharing.temporaryShares.filter(
    (share) => share.until === null || new Date(share.until) > now,
  );
  const seeingIds = [
    ...new Set([
      ...(withoutControl ? others.filter((member) => member.role === "parent") : []).map(
        (member) => member.id,
      ),
      ...chosen.map((member) => member.id),
      ...temporaryShares.flatMap((share) => share.memberIds),
    ]),
  ];
  const ownReminders = reminders.filter(
    (reminder) => reminder.memberId === viewer.id && needsLocation(reminder),
  ).length;
  const usesWhen = (someoneSees: boolean): LocationUses => ({
    reminders: ownReminders,
    integrations: integrationsTold(choice, someoneSees),
  });
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  return {
    viewerId: viewer.id,
    sharing,
    state,
    pausedUntil,
    withoutControl,
    others,
    chosen,
    temporaryShares,
    seeingIds,
    uses: usesWhen(seeingIds.length > 0),
    usesWhen,
    now,
    namesOf: (ids) =>
      ids.flatMap((id) => {
        const name = names.get(id);
        return name === undefined ? [] : [name];
      }),
  };
}
