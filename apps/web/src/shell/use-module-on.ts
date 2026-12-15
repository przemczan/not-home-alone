import { useModules } from "../api/modules.ts";
import { moduleAccess } from "./surfaces.ts";

/**
 * Whether the member may use a module now: it is on and their permission isn't none. False while
 * the modules load, so what needs the module shows only once it is known to be there.
 */
export function useModuleOn(key: string): boolean {
  const modules = useModules();
  return modules.isSuccess && moduleAccess(key, modules.data.modules) === "open";
}
