import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createChatModule } from "./chat.module.ts";

/** Chat, as the platform builds it from its ports (src/modules.ts lists it). */
export const chatModule: ModuleFactory = createChatModule;
