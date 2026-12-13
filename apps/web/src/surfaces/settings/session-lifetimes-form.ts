import { SESSION_LIFETIME_BOUNDS, type SessionLifetimes } from "@nothomealone/contracts";

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** Days with two decimals at most, after a dot or a comma (Polish writes 0,5). */
const daysPattern = /^\d+(?:[.,]\d{1,2})?$/;
const wholePattern = /^\d+$/;

/** The minutes in a number of days as typed, or undefined when it doesn't read as one. */
export function parseDays(text: string): number | undefined {
  const trimmed = text.trim();
  if (!daysPattern.test(trimmed)) return undefined;
  return Math.round(Number(trimmed.replace(",", ".")) * MINUTES_PER_DAY);
}

/** Minutes as a days field shows them: whole days, or two decimals at most. */
export function daysInputValue(minutes: number, language: string): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(minutes / MINUTES_PER_DAY);
}

/** The minutes in hours and minutes as typed, or undefined when either isn't a whole number. */
export function parseHoursAndMinutes(hours: string, minutes: string): number | undefined {
  const hoursText = hours.trim() === "" ? "0" : hours.trim();
  const minutesText = minutes.trim() === "" ? "0" : minutes.trim();
  if (!wholePattern.test(hoursText) || !wholePattern.test(minutesText)) return undefined;
  return Number(hoursText) * MINUTES_PER_HOUR + Number(minutesText);
}

/** Minutes as the hours and minutes fields show them. */
export function hoursAndMinutesInputValues(minutes: number): {
  readonly hours: string;
  readonly minutes: string;
} {
  return {
    hours: String(Math.floor(minutes / MINUTES_PER_HOUR)),
    minutes: String(minutes % MINUTES_PER_HOUR),
  };
}

export interface LifetimeBounds {
  readonly min: number;
  readonly max: number;
}

export type LifetimeField = keyof SessionLifetimes;

/** Each lifetime as typed, in minutes, or undefined when its field doesn't read as a number. */
export type TypedLifetimes = Readonly<Record<LifetimeField, number | undefined>>;

export type LifetimeCheck =
  | { readonly value: number }
  | { readonly problem: "notANumber" }
  | { readonly problem: "outOfRange"; readonly bounds: LifetimeBounds };

/**
 * Checks each lifetime against its range and the others, as the server does
 * (`sessionLifetimesProblems`): an at-most limit is at least its unused one, and a shared-device
 * value no longer than the own-device one. A field's range narrows only by the fields that read.
 */
export function checkLifetimes(typed: TypedLifetimes): Record<LifetimeField, LifetimeCheck> {
  const { ownIdleMinutes, ownMaxMinutes, sharedIdleMinutes, sharedMaxMinutes } =
    SESSION_LIFETIME_BOUNDS;
  const bounds: Record<LifetimeField, LifetimeBounds> = {
    ownIdleMinutes,
    ownMaxMinutes: {
      min: Math.max(ownIdleMinutes.min, typed.ownIdleMinutes ?? 0),
      max: ownMaxMinutes.max,
    },
    sharedIdleMinutes: {
      min: sharedIdleMinutes.min,
      max: Math.min(sharedIdleMinutes.max, typed.ownIdleMinutes ?? Infinity),
    },
    sharedMaxMinutes: {
      min: Math.max(sharedIdleMinutes.min, typed.sharedIdleMinutes ?? 0),
      max: Math.min(sharedMaxMinutes.max, typed.ownMaxMinutes ?? Infinity),
    },
  };
  const check = (field: LifetimeField): LifetimeCheck => {
    const value = typed[field];
    if (value === undefined) return { problem: "notANumber" };
    const { min, max } = bounds[field];
    return value < min || value > max
      ? { problem: "outOfRange", bounds: bounds[field] }
      : { value };
  };
  return {
    ownIdleMinutes: check("ownIdleMinutes"),
    ownMaxMinutes: check("ownMaxMinutes"),
    sharedIdleMinutes: check("sharedIdleMinutes"),
    sharedMaxMinutes: check("sharedMaxMinutes"),
  };
}

/** The lifetimes to save, once every field checks out. */
export function checkedLifetimes(
  checks: Record<LifetimeField, LifetimeCheck>,
): SessionLifetimes | undefined {
  const { ownIdleMinutes, ownMaxMinutes, sharedIdleMinutes, sharedMaxMinutes } = checks;
  if (
    !("value" in ownIdleMinutes) ||
    !("value" in ownMaxMinutes) ||
    !("value" in sharedIdleMinutes) ||
    !("value" in sharedMaxMinutes)
  ) {
    return undefined;
  }
  return {
    ownIdleMinutes: ownIdleMinutes.value,
    ownMaxMinutes: ownMaxMinutes.value,
    sharedIdleMinutes: sharedIdleMinutes.value,
    sharedMaxMinutes: sharedMaxMinutes.value,
  };
}
