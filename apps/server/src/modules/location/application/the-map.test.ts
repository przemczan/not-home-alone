import { describe, expect, it } from "vitest";
import type { Place } from "../domain/place-names.ts";
import type { Position } from "../domain/positions.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { NearName, NearNames } from "../ports/near-names.ts";
import { FamilySharing } from "./family-sharing.ts";
import { ListLocationMembers } from "./the-map.ts";

const NOW = new Date("2027-03-10T10:00:00.000Z");
const FAMILY_ID = "family";
const parent: NamedLocationMember = {
  memberId: "parent",
  role: "parent",
  permission: "edit",
  displayName: "Dad",
};
// A Child without control shares with every Parent by default.
const child: NamedLocationMember = {
  memberId: "child",
  role: "child",
  permission: "edit",
  displayName: "Ola",
};
const school: Place = {
  id: "school",
  name: "School",
  latitude: 52.2299,
  longitude: 21.0124,
  radiusM: 150,
};

function positionAt(latitude: number, longitude: number): Position {
  return {
    id: "position",
    memberId: child.memberId,
    recordedAt: NOW,
    receivedAt: NOW,
    latitude,
    longitude,
    accuracyM: 10,
    mode: "still",
    moving: false,
    silentAtRest: null,
    batteryPercent: 80,
  };
}

/** The Parent's map of a family whose Child's newest position is `position`. */
function listing(position: Position, nearNames: NearNames): ListLocationMembers {
  const members = {
    find: (memberId: string) => [parent, child].find((member) => member.memberId === memberId),
    list: () => [parent, child],
  };
  return new ListLocationMembers({
    members,
    sharing: new FamilySharing({
      members,
      settings: { find: () => undefined, list: () => [], save: () => undefined },
      temporaryShares: {
        listOf: () => [],
        list: () => [],
        add: () => undefined,
        delete: () => false,
        deleteEnded: () => undefined,
      },
      periods: {
        listCurrentAndComing: () => [],
        apply: () => undefined,
        listBetween: () => [],
        listWithAnyoneBetween: () => [],
        deleteEndedBefore: () => undefined,
      },
    }),
    positions: {
      addNew: () => undefined,
      latestOf: () => position,
      listLatest: () => [position],
      saveLatest: () => undefined,
      listBetween: () => [],
      deleteAllOf: () => undefined,
      deleteTakenBefore: () => undefined,
    },
    phoneStates: { find: () => null, list: () => new Map(), save: () => undefined },
    places: { list: () => [school] },
    nearNames,
    clock: { now: () => NOW },
  });
}

/** Names every point the same, and counts how often it was asked. */
function nearNamesGiving(name: NearName | undefined): NearNames & { readonly asked: unknown[] } {
  const asked: unknown[] = [];
  return {
    asked,
    near: async (point) => {
      asked.push(point);
      return name;
    },
  };
}

const actor = {
  familyId: FAMILY_ID,
  memberId: parent.memberId,
  role: "parent",
  sharedDevice: false,
} as const;

describe("ListLocationMembers' place names", () => {
  it("names a position inside a family place by the place, without reading the map file", async () => {
    const nearNames = nearNamesGiving({ road: "Marszałkowska", area: "Śródmieście" });

    const [, member] = await listing(positionAt(52.2298, 21.0123), nearNames).execute(actor);

    expect(member?.latest?.name).toEqual({ kind: "place", place: school });
    expect(nearNames.asked).toEqual([]);
  });

  it("names a position elsewhere by the road and area near it", async () => {
    const nearNames = nearNamesGiving({ road: "Puławska", area: null });

    const [, member] = await listing(positionAt(52.19, 21.02), nearNames).execute(actor);

    expect(member?.latest?.name).toEqual({ kind: "near", road: "Puławska", area: null });
    expect(nearNames.asked).toEqual([positionAt(52.19, 21.02)]);
  });

  it("names nothing elsewhere when the map file can't name it", async () => {
    const [, member] = await listing(positionAt(52.19, 21.02), nearNamesGiving(undefined)).execute(
      actor,
    );

    expect(member?.latest?.position).toEqual(positionAt(52.19, 21.02));
    expect(member?.latest?.name).toBeUndefined();
  });
});

describe("ListLocationMembers' caller", () => {
  it("lists the caller first, marked as them, with their own sharing state", async () => {
    const map = await listing(positionAt(52.19, 21.02), nearNamesGiving(undefined)).execute(actor);

    // A Parent shares with nobody by default, so the Parent sees themselves as not sharing.
    expect(map.map(({ memberId, isYou, state }) => ({ memberId, isYou, state }))).toEqual([
      { memberId: parent.memberId, isYou: true, state: "not-sharing" },
      { memberId: child.memberId, isYou: false, state: "sharing" },
    ]);
  });
});
