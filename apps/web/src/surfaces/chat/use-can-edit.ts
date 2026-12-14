import { CHAT_MODULE_KEY } from "@nothomealone/contracts";
import { useModules } from "../../api/modules.ts";

/**
 * Whether the member may start conversations, not only read them. The module gate opens the
 * screens only once the modules are loaded, so false means "view": the screens then hide what
 * changes anything, and the server refuses it either way. Within a conversation its own `can`
 * flags say what the member may do.
 */
export function useCanEdit(): boolean {
  const modules = useModules();
  const module = modules.data?.modules.find((entry) => entry.key === CHAT_MODULE_KEY);
  return module?.permission === "edit";
}
