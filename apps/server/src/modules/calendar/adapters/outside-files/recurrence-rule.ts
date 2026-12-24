import { RRuleTemporal } from "rrule-temporal";
import { Temporal } from "temporal-polyfill";
import type { IcalProperty } from "./ical-components.ts";
import { untilOf, type IcalTime } from "./ical-times.ts";

// As domain/recurrence.ts does, a rule is worked out on the wall clock, on a zone without offsets
// (docs/calendar/decisions/0007-recurrence-library.md). It takes any RRULE of the four frequencies
// the calendar knows, not only the repeats its own editor makes.

/** The rule's parts but its end, by rrule-temporal's names. */
interface RulePattern {
  readonly freq: (typeof FREQUENCIES)[number];
  readonly interval: number;
  readonly wkst: string;
  readonly byDay?: string[];
  readonly bySecond?: number[];
  readonly byMinute?: number[];
  readonly byHour?: number[];
  readonly byMonthDay?: number[];
  readonly byYearDay?: number[];
  readonly byWeekNo?: number[];
  readonly byMonth?: number[];
  readonly bySetPos?: number[];
}

export interface RecurrenceRule {
  readonly pattern: RulePattern;
  readonly count: number | undefined;
  readonly until: IcalTime | undefined;
}

/** What a rule repeats: an event's or a zone change's first start, on its wall clock. */
export interface RepeatedStart {
  readonly wallClock: Temporal.PlainDateTime;
  readonly isDate: boolean;
  /** The wall clock at a moment, for an UNTIL in UTC. */
  wallClockAt(moment: number): Temporal.PlainDateTime;
}

const WALL_CLOCK_ZONE = "UTC";
const FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
/** ical.js numbers WKST from Sunday, 1. */
const WEEK_STARTS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
/** Enough periods for a daily rule of 270 years; the library's 10,000 end a daily COUNT after 27. */
const MAX_PERIODS = 100_000;
const KNOWN_PARTS = new Set([
  "",
  "freq",
  "interval",
  "count",
  "until",
  "wkst",
  "bysecond",
  "byminute",
  "byhour",
  "byday",
  "bymonthday",
  "byyearday",
  "byweekno",
  "bymonth",
  "bysetpos",
]);

/** The rule of an RRULE; throws for one with a part or a frequency the calendar can't follow. */
export function recurrenceRuleOf({ value }: IcalProperty): RecurrenceRule {
  const parts = new Map(Object.entries(Object(value)));
  for (const name of parts.keys()) {
    if (!KNOWN_PARTS.has(name)) throw new RangeError(`Unknown rule part: ${name}`);
  }
  const freq = FREQUENCIES.find((frequency) => frequency === parts.get("freq"));
  if (freq === undefined) throw new RangeError("Not a frequency the calendar follows");
  const until = parts.get("until");
  const count = parts.get("count");
  if (count !== undefined && !(Number(count) >= 1)) throw new RangeError("Not a count");
  return {
    pattern: {
      freq,
      interval: Number(parts.get("interval") ?? 1),
      wkst: WEEK_STARTS[Number(parts.get("wkst") ?? 2) - 1] ?? "MO",
      ...numbers(parts, "bySecond", 59),
      ...numbers(parts, "byMinute", 59),
      ...numbers(parts, "byHour", 23),
      ...numbers(parts, "byMonthDay", 31),
      ...numbers(parts, "byYearDay", 366),
      ...numbers(parts, "byWeekNo", 53),
      ...numbers(parts, "byMonth", 12),
      ...numbers(parts, "bySetPos", 366),
      ...(parts.has("byday") && { byDay: listOf(parts.get("byday")).map(String) }),
    },
    count: count === undefined ? undefined : Number(count),
    until: typeof until === "string" ? untilOf(until) : undefined,
  };
}

/**
 * The rule's starts between two moments of the wall clock, as UTC would have them, and the first
 * start wherever it is. The first start always counts as the first occurrence, even one off the
 * rule's pattern (RFC 5545 §3.8.5.3), but none is left of a rule that ends before it.
 */
export function startsOf(
  rule: RecurrenceRule,
  first: RepeatedStart,
  from: number,
  to: number,
): Temporal.PlainDateTime[] {
  const until = rule.until === undefined ? undefined : lastStart(rule.until, first);
  if (until !== undefined && Temporal.PlainDateTime.compare(until, first.wallClock) < 0) return [];

  const dtstart = first.wallClock.toZonedDateTime(WALL_CLOCK_ZONE);
  const repeating = new RRuleTemporal({
    ...patternFor(rule.pattern, first.isDate),
    dtstart,
    ...(until !== undefined && { until: until.toZonedDateTime(WALL_CLOCK_ZONE) }),
    maxIterations: MAX_PERIODS,
    strict: true,
    temporal: Temporal,
  });
  const window = [new Date(from), new Date(to)] as const;
  if (rule.count === undefined) {
    return [first.wallClock, ...wallClocks(repeating.between(...window, true))];
  }
  if (until !== undefined) throw new RangeError("A rule ends by COUNT or by UNTIL, not by both");
  const isOnPattern = repeating.between(dtstart, dtstart, true).length > 0;
  const count = isOnPattern ? rule.count : rule.count - 1;
  if (count === 0) return [first.wallClock];
  return [first.wallClock, ...wallClocks(repeating.with({ count }).between(...window, true))];
}

function wallClocks(dates: readonly Temporal.ZonedDateTime[]): Temporal.PlainDateTime[] {
  return dates.map((date) => date.toPlainDateTime());
}

/** The last wall-clock moment an occurrence may start at. */
function lastStart(until: IcalTime, first: RepeatedStart): Temporal.PlainDateTime {
  if (first.isDate) return until.wallClock.withPlainTime();
  if (until.form === "date") return until.wallClock.withPlainTime("23:59:59");
  if (until.form === "local") return until.wallClock;
  return first.wallClockAt(until.wallClock.toZonedDateTime("UTC").epochMilliseconds);
}

/** RFC 5545 §3.3.10: a date's rule ignores the parts about the time of day. */
function patternFor(pattern: RulePattern, isDate: boolean): RulePattern {
  if (!isDate) return pattern;
  const { byHour: _hour, byMinute: _minute, bySecond: _second, ...dayPattern } = pattern;
  return dayPattern;
}

/** A part's numbers under rrule-temporal's name, which drops one out of bounds without a word. */
function numbers<Name extends string>(
  parts: ReadonlyMap<string, unknown>,
  name: Name,
  highest: number,
): Partial<Record<Name, number[]>> {
  const part = name.toLowerCase();
  if (!parts.has(part)) return {};
  const values = listOf(parts.get(part)).map(Number);
  const isTimeOfDay = part === "byhour" || part === "byminute" || part === "bysecond";
  for (const value of values) {
    if (!Number.isInteger(value) || Math.abs(value) > highest || (value === 0 && !isTimeOfDay)) {
      throw new RangeError(`Not a value of ${name}`);
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a computed key widens to string.
  return { [name]: values } as Partial<Record<Name, number[]>>;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}
