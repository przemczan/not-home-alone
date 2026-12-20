import type { LocationMember, Member, MemberColour } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useLocationMembers } from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { memberName } from "../../shell/member-name.ts";

/** A member on the caller's map, with what the family's list says of them. */
export interface LocationPerson {
  readonly location: LocationMember;
  readonly name: string;
  readonly colour: MemberColour;
  readonly avatarUrl: string | undefined;
}

/**
 * Who the map lists: those who share with the caller, newest first, then those not on the map; and
 * the caller, who is drawn as their own dot but never listed (design 1.5).
 */
export interface LocationPeople {
  /** Sharing with the caller, a Child's location off included: newest position first. */
  readonly sharing: readonly LocationPerson[];
  /** Paused or not sharing: listed, with no marker (assumption 12). */
  readonly notOnMap: readonly LocationPerson[];
  /** The caller, with their own sharing state and newest position. */
  readonly you: LocationPerson | undefined;
}

/** Whether the member has a marker: a newest position, while sharing or with their location off. */
export function isOnMap(person: LocationPerson): boolean {
  const { state, latest } = person.location;
  return latest !== undefined && (state === "sharing" || state === "location-off");
}

/** Paused or not sharing: listed, with no marker. */
function notOnMap(person: LocationPerson): boolean {
  return person.location.state === "paused" || person.location.state === "not-sharing";
}

function newestFirst(a: LocationPerson, b: LocationPerson): number {
  const aAt = a.location.latest?.recordedAt;
  const bAt = b.location.latest?.recordedAt;
  if (aAt !== undefined && bAt !== undefined) return bAt.localeCompare(aAt);
  // One without a position yet goes after those with one.
  if (aAt !== undefined) return -1;
  if (bAt !== undefined) return 1;
  return a.name.localeCompare(b.name);
}

/** Sorts the map's members into the list's two groups. */
function peopleOf(
  location: readonly LocationMember[],
  members: readonly Member[],
  nameOf: (member: Member) => string,
): LocationPeople {
  const byId = new Map(members.map((member) => [member.id, member]));
  const everyone = location.flatMap((entry): LocationPerson[] => {
    const member = byId.get(entry.memberId);
    // A member the list doesn't know yet waits.
    if (member === undefined) return [];
    return [
      {
        location: entry,
        name: nameOf(member),
        colour: member.colour,
        avatarUrl: member.avatarUrl ?? undefined,
      },
    ];
  });
  const people = everyone.filter((person) => !person.location.isYou);
  return {
    sharing: people.filter((person) => !notOnMap(person)).toSorted(newestFirst),
    notOnMap: people
      .filter((person) => notOnMap(person))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    you: everyone.find((person) => person.location.isYou),
  };
}

/** The members on the caller's map with their names and colours, once both lists are in. */
export function useLocationPeople() {
  const { t } = useTranslation("location");
  const location = useLocationMembers();
  const members = useMembers();
  const people =
    location.data !== undefined && members.data !== undefined
      ? peopleOf(location.data.members, members.data.members, (member) => memberName(member, t))
      : undefined;
  return {
    people,
    error: location.error ?? members.error,
    retry: () => {
      void location.refetch();
      void members.refetch();
    },
    retrying: location.isFetching || members.isFetching,
  };
}
