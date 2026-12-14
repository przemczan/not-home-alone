import type { Logger } from "../logger.ts";
import type { DataRemoved } from "./module-definition.ts";

/**
 * Runs each module's `afterCommit` once its data change committed. The change stands whatever they
 * do, so one that throws is logged and the rest still run.
 */
export function runModulesAfterCommit(removed: readonly DataRemoved[], logger: Logger): void {
  for (const { afterCommit } of removed) {
    if (afterCommit === undefined) continue;
    try {
      afterCommit();
    } catch (error) {
      logger.error({ err: error }, "A module's work after removing its data failed");
    }
  }
}
