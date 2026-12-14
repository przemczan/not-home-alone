// The baseline's steps and the figures read from their samples (the memory baseline ADR's table).
import type { ProfileName } from "./arguments.ts";
import type { MemorySample, PhaseMark, Sample } from "./samples.ts";
import { maximum, median } from "./stats.ts";

export type PhaseLoad =
  | { readonly kind: "rest" }
  | { readonly kind: "profile"; readonly profile: ProfileName }
  | { readonly kind: "idle-sockets"; readonly sockets: number }
  /** Sends the media samples one by one; it lasts as long as they take, not `seconds`. */
  | { readonly kind: "media" };

export interface Phase {
  readonly name: PhaseName;
  readonly seconds: number;
  readonly load: PhaseLoad;
}

export const phaseNames = [
  "idle-after-start",
  "warm-up",
  "rest-after-warm-up",
  "steady",
  "rest-before-sockets",
  "idle-sockets",
  "stress",
  "media",
  "idle-after-load",
] as const;

export type PhaseName = (typeof phaseNames)[number];

export function isPhaseName(name: string): name is PhaseName {
  return (phaseNames as readonly string[]).includes(name);
}

export const IDLE_SOCKETS = 200;

/**
 * Idle after start's window: longer than the 30 s between heap reports, so it holds at least one,
 * which a window of exactly 30 s can miss by a few ms. The server settles within 15 s of its start.
 */
const IDLE_AFTER_START_WINDOW_SECONDS = 45;

/**
 * The steps in order; the family is seeded before the first that needs it, the second in a full
 * run. `--steps` runs some of them, in this order.
 */
export const phases: readonly Phase[] = [
  { name: "idle-after-start", seconds: 60, load: { kind: "rest" } },
  { name: "warm-up", seconds: 300, load: { kind: "profile", profile: "family" } },
  { name: "rest-after-warm-up", seconds: 120, load: { kind: "rest" } },
  { name: "steady", seconds: 1200, load: { kind: "profile", profile: "family" } },
  { name: "rest-before-sockets", seconds: 60, load: { kind: "rest" } },
  { name: "idle-sockets", seconds: 120, load: { kind: "idle-sockets", sockets: IDLE_SOCKETS } },
  { name: "stress", seconds: 600, load: { kind: "profile", profile: "stress" } },
  { name: "media", seconds: 0, load: { kind: "media" } },
  { name: "idle-after-load", seconds: 300, load: { kind: "rest" } },
];

export const metrics = [
  "vmRss",
  "rssAnon",
  "rssFile",
  "serviceMemoryCurrent",
  "containerMemoryCurrent",
  "heapUsed",
  "heapTotal",
  "external",
] as const;

export type Metric = (typeof metrics)[number];

/** Each metric in bytes; null where no sample in the window gave it. */
export type Figure = Readonly<Record<Metric, number | null>>;

/** The figures of the steps run; a figure whose steps weren't all run is left out. */
export interface Figures {
  readonly idleAfterStart?: Figure;
  readonly idleAfterWarmUp?: Figure;
  /** The median of the steady family load's last 15 of 20 minutes. */
  readonly steady?: Figure;
  readonly peak?: Figure;
  /** What one more open socket holds: the 200 idle sockets' figure less the rest before, / 200. */
  readonly perSocket?: Figure;
  readonly stressPeak?: Figure;
  /** The most while the media samples were sent and their copies made. */
  readonly mediaPeak?: Figure;
  readonly idleAfterLoad?: Figure;
  /**
   * VmHWM, the most the server held at any time, at the end of the family and stress loads and
   * the media step; null for a step not run. The media step's is its truest peak: it may be
   * shorter than a few samples.
   */
  readonly highWaterMark: {
    readonly steady: number | null;
    readonly stress: number | null;
    readonly media: number | null;
  };
}

interface Window {
  readonly from: number;
  readonly to: number;
}

function phaseWindow(samples: readonly Sample[], name: string): Window {
  const marks = samples.filter(
    (sample): sample is PhaseMark => sample.kind === "phase" && sample.name === name,
  );
  const start = marks.find((mark) => mark.event === "start");
  const end = marks.find((mark) => mark.event === "end");
  if (start === undefined || end === undefined) throw new Error(`The samples lack phase ${name}`);
  return { from: start.t, to: end.t };
}

/** The phase's last `seconds`, or all of it when it is shorter. */
function lastOf(window: Window, seconds: number): Window {
  return { from: Math.max(window.from, window.to - seconds), to: window.to };
}

function valuesIn(samples: readonly Sample[], window: Window, metric: Metric): number[] {
  const values: number[] = [];
  for (const sample of samples) {
    if (sample.kind === "phase" || sample.t < window.from || sample.t > window.to) continue;
    const value = (sample as Partial<Record<Metric, number | null>>)[metric];
    if (typeof value === "number") values.push(value);
  }
  return values;
}

function figure(
  samples: readonly Sample[],
  window: Window,
  statistic: (values: readonly number[]) => number | undefined,
): Figure {
  return eachMetric((metric) => statistic(valuesIn(samples, window, metric)) ?? null);
}

function perSocket(loaded: Figure, rest: Figure, sockets: number): Figure {
  return eachMetric((metric) => {
    const a = loaded[metric];
    const b = rest[metric];
    return a === null || b === null ? null : (a - b) / sockets;
  });
}

function eachMetric(valueOf: (metric: Metric) => number | null): Figure {
  return {
    vmRss: valueOf("vmRss"),
    rssAnon: valueOf("rssAnon"),
    rssFile: valueOf("rssFile"),
    serviceMemoryCurrent: valueOf("serviceMemoryCurrent"),
    containerMemoryCurrent: valueOf("containerMemoryCurrent"),
    heapUsed: valueOf("heapUsed"),
    heapTotal: valueOf("heapTotal"),
    external: valueOf("external"),
  };
}

function lastHighWaterMark(samples: readonly Sample[], window: Window): number | null {
  const marks = samples.filter(
    (sample): sample is MemorySample =>
      sample.kind === "memory" && sample.t >= window.from && sample.t <= window.to,
  );
  return maximum(marks.flatMap((sample) => (sample.vmHwm === null ? [] : [sample.vmHwm]))) ?? null;
}

type Rows = { -readonly [Name in keyof Omit<Figures, "highWaterMark">]?: Figure };

/**
 * Reads the baseline's figures from its samples and phase marks. `scale` is the run's time scale,
 * which shortens the windows as it shortened the phases; `steps` are the steps run, every one by
 * default, and each must have its marks.
 */
export function computeFigures(
  samples: readonly Sample[],
  scale = 1,
  steps: readonly PhaseName[] = phaseNames,
): Figures {
  const ran = (...names: readonly PhaseName[]) => names.every((name) => steps.includes(name));
  const window = (name: PhaseName) => phaseWindow(samples, name);
  const last = (name: PhaseName, seconds: number) => lastOf(window(name), seconds * scale);
  const highWaterMark = (name: PhaseName) =>
    ran(name) ? lastHighWaterMark(samples, window(name)) : null;
  const rows: Rows = {};
  if (ran("idle-after-start")) {
    rows.idleAfterStart = figure(
      samples,
      last("idle-after-start", IDLE_AFTER_START_WINDOW_SECONDS),
      median,
    );
  }
  if (ran("rest-after-warm-up")) {
    rows.idleAfterWarmUp = figure(samples, last("rest-after-warm-up", 60), median);
  }
  if (ran("steady")) {
    rows.steady = figure(samples, last("steady", 900), median);
    rows.peak = figure(samples, window("steady"), maximum);
  }
  if (ran("rest-before-sockets", "idle-sockets")) {
    const restBeforeSockets = figure(samples, last("rest-before-sockets", 30), median);
    const withSockets = figure(samples, last("idle-sockets", 60), median);
    rows.perSocket = perSocket(withSockets, restBeforeSockets, IDLE_SOCKETS);
  }
  if (ran("stress")) rows.stressPeak = figure(samples, window("stress"), maximum);
  if (ran("media")) rows.mediaPeak = figure(samples, window("media"), maximum);
  if (ran("idle-after-load")) {
    rows.idleAfterLoad = figure(samples, last("idle-after-load", 60), median);
  }
  return {
    ...rows,
    highWaterMark: {
      steady: highWaterMark("steady"),
      stress: highWaterMark("stress"),
      media: highWaterMark("media"),
    },
  };
}
