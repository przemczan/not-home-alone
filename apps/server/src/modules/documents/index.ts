import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createDocumentsModule } from "./documents.module.ts";

/** Documents, as the platform builds it from its ports (src/modules.ts lists it). */
export const documentsModule: ModuleFactory = createDocumentsModule;
