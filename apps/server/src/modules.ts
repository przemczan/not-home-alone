import { calendarModule } from "./modules/calendar/index.ts";
import { chatModule } from "./modules/chat/index.ts";
import { documentsModule } from "./modules/documents/index.ts";
import { locationModule } from "./modules/location/index.ts";
import { notesModule } from "./modules/notes/index.ts";
import { shoppingListModule } from "./modules/shopping-list/index.ts";
import { rewardsModule, tasksModule } from "./modules/tasks/index.ts";
import { webhooksModule } from "./modules/webhooks/index.ts";
import type { ModuleFactory } from "./platform/modules/index.ts";

/**
 * The instance's switchable modules, in the order clients list them: the one file that imports a
 * module's index.ts for the platform (docs/modules/decisions/0001-module-definition.md). It sits
 * above the platform and the modules; main.ts hands it to the app. Accounts is core, never listed.
 */
export const modules: readonly ModuleFactory[] = [
  shoppingListModule,
  calendarModule,
  chatModule,
  tasksModule,
  rewardsModule,
  notesModule,
  locationModule,
  documentsModule,
  webhooksModule,
];
