import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createTasksModule } from "./tasks.module.ts";

/** Tasks, as the platform builds it from its ports (src/modules.ts lists it). */
export const tasksModule: ModuleFactory = createTasksModule;

/**
 * Rewards, which lives beside tasks as its points are written in the tasks transaction
 * (docs/rewards/spec.md); its own folder's index.ts is its only entry point.
 */
export { rewardsModule } from "./rewards/index.ts";
