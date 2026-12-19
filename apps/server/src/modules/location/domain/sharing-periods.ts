import type { SharingInterval } from "./who-sees-whom.ts";

/**
 * A stored sharing period (docs/location/data.md#tables): the member shared with the viewer from
 * `from` until `to`, null while it lasts.
 */
export interface SharingPeriod {
  readonly id: string;
  readonly memberId: string;
  readonly viewerId: string;
  readonly from: Date;
  readonly to: Date | null;
}

/** The writes that bring one member's stored periods in line with what is planned from now on. */
export interface SharingPeriodChanges {
  /** Periods whose end changes: the one lasting now, closed at now or given the planned end. */
  readonly ends: readonly { readonly id: string; readonly to: Date | null }[];
  /** Periods still to come that no longer match the plan. */
  readonly deletions: readonly string[];
  /** Planned stretches no stored period holds yet. */
  readonly additions: readonly {
    readonly viewerId: string;
    readonly from: Date;
    readonly to: Date | null;
  }[];
}

export function hasNoChanges(changes: SharingPeriodChanges): boolean {
  return (
    changes.ends.length === 0 && changes.deletions.length === 0 && changes.additions.length === 0
  );
}

/**
 * Plans the period writes for one member at `now`, from their stored periods that last now or are
 * still to come and the stretches planned for each viewer from now on. Periods that ended stay as
 * history. No job runs when a time comes, so a stretch bounded in time is written whole now.
 */
export function reconcileSharingPeriods(
  stored: readonly SharingPeriod[],
  planned: ReadonlyMap<string, readonly SharingInterval[]>,
  now: Date,
): SharingPeriodChanges {
  const ends: { id: string; to: Date | null }[] = [];
  const deletions: string[] = [];
  const additions: { viewerId: string; from: Date; to: Date | null }[] = [];
  const viewerIds = new Set([...stored.map((period) => period.viewerId), ...planned.keys()]);

  for (const viewerId of viewerIds) {
    const remaining = [...(planned.get(viewerId) ?? [])];
    const own = stored.filter((period) => period.viewerId === viewerId);
    for (const period of own.filter((candidate) => isLasting(candidate, now))) {
      const continuing = remaining.findIndex((interval) => sameMoment(interval.from, now));
      if (continuing === -1) {
        ends.push({ id: period.id, to: now });
        continue;
      }
      const [interval] = remaining.splice(continuing, 1);
      if (interval !== undefined && !sameEnd(period.to, interval.to)) {
        ends.push({ id: period.id, to: interval.to });
      }
    }
    for (const period of own.filter((candidate) => candidate.from > now)) {
      const matching = remaining.findIndex(
        (interval) => sameMoment(interval.from, period.from) && sameEnd(interval.to, period.to),
      );
      if (matching === -1) deletions.push(period.id);
      else remaining.splice(matching, 1);
    }
    for (const interval of remaining) additions.push({ viewerId, ...interval });
  }
  return { ends, deletions, additions };
}

/** Whether the period holds at `now`: it started and hasn't ended. */
function isLasting(period: SharingPeriod, now: Date): boolean {
  return period.from <= now && (period.to === null || period.to > now);
}

function sameMoment(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

function sameEnd(a: Date | null, b: Date | null): boolean {
  if (a === null || b === null) return a === b;
  return sameMoment(a, b);
}
