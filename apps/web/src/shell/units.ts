import { GIB, MIB } from "@nothomealone/contracts";

/** A unit a size is shown and typed in; binary, as the contracts' bounds are (MB = MiB). */
export type SizeUnit = "MB" | "GB";

const unitBytes: Record<SizeUnit, number> = { MB: MIB, GB: GIB };

/** MB are typed as whole numbers; GB with one decimal at most, such as 0.5. */
const fractionDigits: Record<SizeUnit, number> = { MB: 0, GB: 1 };

/** Digits with at most one decimal, after a dot or a comma (Polish writes 0,5). */
const decimalPattern = /^\d+(?:[.,]\d)?$/;
const wholePattern = /^\d+$/;

/**
 * The bytes in a size typed in `unit`, or undefined when the text isn't a number that unit takes:
 * a whole number of MB, or GB with one decimal at most.
 */
export function parseSize(text: string, unit: SizeUnit): number | undefined {
  const trimmed = text.trim();
  const pattern = fractionDigits[unit] === 0 ? wholePattern : decimalPattern;
  if (!pattern.test(trimmed)) return undefined;
  return Math.round(Number(trimmed.replace(",", ".")) * unitBytes[unit]);
}

/** A size as an input shows it in `unit`: no unit, no grouping, the language's decimal mark. */
export function sizeInputValue(bytes: number, unit: SizeUnit, language: string): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: fractionDigits[unit],
    useGrouping: false,
  }).format(bytes / unitBytes[unit]);
}

/** A size to read, such as "37.2 GB": in `unit`, or in GB from 1 GB up and in MB below. */
export function formatSize(
  bytes: number,
  language: string,
  unit: SizeUnit = bytes >= GIB ? "GB" : "MB",
): string {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
    bytes / unitBytes[unit],
  );
  return `${number} ${unit}`;
}
