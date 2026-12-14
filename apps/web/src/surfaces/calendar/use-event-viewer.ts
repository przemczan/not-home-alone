import { CALENDAR_MODULE_KEY } from "@nothomealone/contracts";
import { useModules } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import type { EventViewer } from "./event-rules.ts";

/**
 * The signed-in member as the event rules read them. The module gate opens the screens only once
 * the modules are loaded, so undefined means the member may do nothing: the screens then hide what
 * changes anything, and the server refuses it either way.
 */
export function useEventViewer(): EventViewer | undefined {
  const session = useSession();
  const modules = useModules();
  const member = session.data?.signedIn === true ? session.data.member : undefined;
  const permission = modules.data?.modules.find(
    (entry) => entry.key === CALENDAR_MODULE_KEY,
  )?.permission;
  if (member === undefined || permission === undefined || permission === "none") return undefined;
  return {
    memberId: member.id,
    role: member.role,
    isAdmin: actsAsAdmin(member),
    permission,
  };
}
