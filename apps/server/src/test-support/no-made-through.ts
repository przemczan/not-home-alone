import type { ItemsMadeThrough, ModuleMadeThrough } from "../platform/modules/index.ts";

/** The record of a module's test in which nothing is made through a connection. */
export const nothingMadeThrough: ItemsMadeThrough = {
  added: () => undefined,
  continued: () => undefined,
  changed: () => undefined,
  removed: () => undefined,
  of: () => new Map(),
};

export const noMadeThrough: ModuleMadeThrough = { of: () => nothingMadeThrough };
