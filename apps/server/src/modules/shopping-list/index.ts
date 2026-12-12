import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createShoppingListModule } from "./shopping-list.module.ts";

/** The shopping list, as the platform builds it from its ports (src/modules.ts lists it). */
export const shoppingListModule: ModuleFactory = createShoppingListModule;
