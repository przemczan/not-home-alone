import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createLocationModule } from "./location.module.ts";

/** Location, as the platform builds it from its ports (src/modules.ts lists it). */
export const locationModule: ModuleFactory = createLocationModule;
