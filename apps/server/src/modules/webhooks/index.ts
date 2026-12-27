import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createWebhooksModule } from "./webhooks.module.ts";

/** Webhooks, as the platform builds it from its ports (src/modules.ts lists it). */
export const webhooksModule: ModuleFactory = createWebhooksModule;
