import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import { useModules } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import type { TaskViewer } from "./task-rules.ts";

/**
 * The signed-in member as the task rules read them. The module gate opens the screens only once
 * the modules are loaded, so undefined means the member may do nothing: the screens then hide what
 * changes anything, and the server refuses it either way.
 */
export function useTaskViewer(): TaskViewer | undefined {
  const session = useSession();
  const modules = useModules();
  const member = session.data?.signedIn === true ? session.data.member : undefined;
  const permission = modules.data?.modules.find(
    (entry) => entry.key === TASKS_MODULE_KEY,
  )?.permission;
  if (member === undefined || permission === undefined || permission === "none") return undefined;
  return {
    memberId: member.id,
    role: member.role,
    isAdmin: actsAsAdmin(member),
    permission,
  };
}
