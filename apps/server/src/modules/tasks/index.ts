import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createTasksModule } from "./tasks.module.ts";

/** Tasks, as the platform builds it from its ports (src/modules.ts lists it). */
export const tasksModule: ModuleFactory = createTasksModule;
