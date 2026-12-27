import { WEBHOOKS_MODULE_KEY } from "@nothomealone/contracts";
import { useModules } from "../../../api/modules.ts";
import { useWebhooks } from "../../../api/webhooks.ts";
import { moduleAccess } from "../../../shell/surfaces.ts";

/** The family's webhooks, or that their module is off, when the server answers none of them. */
export function useFamilyWebhooks() {
  const modules = useModules();
  const moduleOff =
    modules.data !== undefined &&
    moduleAccess(WEBHOOKS_MODULE_KEY, modules.data.modules) === "switched-off";
  const webhooks = useWebhooks({ enabled: !modules.isPending && !moduleOff });
  return { moduleOff, webhooks };
}
