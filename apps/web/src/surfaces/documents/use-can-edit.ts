import { DOCUMENTS_MODULE_KEY } from "@nothomealone/contracts";
import { useModules } from "../../api/modules.ts";

/**
 * Whether the member may add documents, not only read them; what they may do with one is in its
 * own `actions`. The module gate opens the screens only once the modules are loaded, so false
 * means "view".
 */
export function useCanEdit(): boolean {
  const modules = useModules();
  const module = modules.data?.modules.find((entry) => entry.key === DOCUMENTS_MODULE_KEY);
  return module?.permission === "edit";
}
