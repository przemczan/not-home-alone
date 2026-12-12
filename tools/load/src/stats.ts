/** A random number in [0, 1), as Math.random gives; tests pass a fixed sequence. */
export type Random = () => number;

/** The value at quantile `q` (0–1) by the nearest-rank method; undefined for no values. */
export function quantile(values: readonly number[], q: number): number | undefined {
  if (values.length === 0) return undefined;
  if (q < 0 || q > 1) throw new RangeError(`A quantile is between 0 and 1, not ${String(q)}`);
  const sorted = values.toSorted((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(q * sorted.length));
  return sorted[rank - 1];
}

export function median(values: readonly number[]): number | undefined {
  return quantile(values, 0.5);
}

export function p95(values: readonly number[]): number | undefined {
  return quantile(values, 0.95);
}

/** The largest value, by a loop: spreading a long run's values into Math.max overflows the stack. */
export function maximum(values: readonly number[]): number | undefined {
  let largest: number | undefined;
  for (const value of values) if (largest === undefined || value > largest) largest = value;
  return largest;
}

/**
 * The wait before a member's next action: the mean with ±50 % uniform jitter, so members don't act
 * in step and the average rate stays one action per `meanSeconds`.
 */
export function jitteredDelaySeconds(meanSeconds: number, random: Random): number {
  return meanSeconds * (0.5 + random());
}

export type ActionKind = "add" | "tick" | "untick";

/** What a member sees of a list when choosing an action: how many items are open and bought. */
export interface ListCounts {
  readonly open: number;
  readonly bought: number;
}

/**
 * A member's next action on a list, chosen at random among those that change something: adding
 * an item, ticking an open one or unticking a bought one. Adding stops once the list holds twice
 * its seeded size, so a long run keeps lists the size a family's are.
 */
export function chooseAction(counts: ListCounts, seededItems: number, random: Random): ActionKind {
  const possible: ActionKind[] = [];
  if (counts.open + counts.bought < seededItems * 2) possible.push("add");
  if (counts.open > 0) possible.push("tick");
  if (counts.bought > 0) possible.push("untick");
  if (possible.length === 0) return "add";
  return possible[Math.min(possible.length - 1, Math.floor(random() * possible.length))] ?? "add";
}

/**
 * Below this share of the target rate a load fell behind: members wait for each answer before
 * their next action, so a slow server lowers the rate instead of queueing writes.
 */
export const FELL_BEHIND_SHARE = 0.8;

/** Whether a load reached too little of its target write rate for its figures to be that load's. */
export function fellBehind(writesPerSecond: number, targetWritesPerSecond: number): boolean {
  return targetWritesPerSecond > 0 && writesPerSecond < targetWritesPerSecond * FELL_BEHIND_SHARE;
}

/** Picks one element at random; undefined for none. */
export function pick<T>(values: readonly T[], random: Random): T | undefined {
  if (values.length === 0) return undefined;
  return values[Math.min(values.length - 1, Math.floor(random() * values.length))];
}
