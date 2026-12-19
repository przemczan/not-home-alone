import { describe, expect, it } from "vitest";
import { reconcileSharingPeriods, type SharingPeriod } from "./sharing-periods.ts";
import type { SharingInterval } from "./who-sees-whom.ts";

const now = new Date("2026-12-19T12:00:00.000Z");
const inAnHour = new Date("2026-12-19T13:00:00.000Z");
const inTwoHours = new Date("2026-12-19T14:00:00.000Z");
const anHourAgo = new Date("2026-12-19T11:00:00.000Z");

function period(id: string, viewerId: string, from: Date, to: Date | null): SharingPeriod {
  return { id, memberId: "mum", viewerId, from, to };
}

function plan(
  entries: readonly (readonly [string, readonly SharingInterval[]])[],
): ReadonlyMap<string, readonly SharingInterval[]> {
  return new Map(entries);
}

describe("reconciling sharing periods", () => {
  it("opens a period from now for a new viewer", () => {
    const changes = reconcileSharingPeriods([], plan([["dad", [{ from: now, to: null }]]]), now);

    expect(changes).toEqual({
      ends: [],
      deletions: [],
      additions: [{ viewerId: "dad", from: now, to: null }],
    });
  });

  it("leaves a lasting period that goes on as it is", () => {
    const changes = reconcileSharingPeriods(
      [period("p1", "dad", anHourAgo, null)],
      plan([["dad", [{ from: now, to: null }]]]),
      now,
    );

    expect(changes).toEqual({ ends: [], deletions: [], additions: [] });
  });

  it("closes the lasting period at now when sharing stops", () => {
    const changes = reconcileSharingPeriods([period("p1", "dad", anHourAgo, null)], plan([]), now);

    expect(changes).toEqual({ ends: [{ id: "p1", to: now }], deletions: [], additions: [] });
  });

  it("closes the lasting period and writes the next from a pause's end", () => {
    const changes = reconcileSharingPeriods(
      [period("p1", "dad", anHourAgo, null)],
      plan([["dad", [{ from: inAnHour, to: null }]]]),
      now,
    );

    expect(changes).toEqual({
      ends: [{ id: "p1", to: now }],
      deletions: [],
      additions: [{ viewerId: "dad", from: inAnHour, to: null }],
    });
  });

  it("gives the lasting period its new end when a temporary share ends at another time", () => {
    const changes = reconcileSharingPeriods(
      [period("p1", "tom", anHourAgo, inAnHour)],
      plan([["tom", [{ from: now, to: inTwoHours }]]]),
      now,
    );

    expect(changes).toEqual({
      ends: [{ id: "p1", to: inTwoHours }],
      deletions: [],
      additions: [],
    });
  });

  it("deletes a period still to come that no longer matches, keeps one that does", () => {
    const changes = reconcileSharingPeriods(
      [period("p1", "dad", inAnHour, null), period("p2", "tom", inAnHour, inTwoHours)],
      plan([["tom", [{ from: inAnHour, to: inTwoHours }]]]),
      now,
    );

    expect(changes).toEqual({ ends: [], deletions: ["p1"], additions: [] });
  });
});
