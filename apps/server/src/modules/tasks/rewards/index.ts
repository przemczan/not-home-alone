import type { ModuleFactory } from "../../../platform/modules/index.ts";
import { createRewardsModule } from "./rewards.module.ts";

/** Rewards, as the platform builds it from its ports (src/modules.ts lists it, after tasks). */
export const rewardsModule: ModuleFactory = createRewardsModule;
