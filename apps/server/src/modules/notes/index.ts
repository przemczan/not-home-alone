import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createNotesModule } from "./notes.module.ts";

/** Notes, as the platform builds it from its ports (src/modules.ts lists it). */
export const notesModule: ModuleFactory = createNotesModule;
