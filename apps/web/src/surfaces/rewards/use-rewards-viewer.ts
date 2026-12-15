import { REWARDS_MODULE_KEY } from "@nothomealone/contracts";
import { useSession } from "../../api/session.ts";
import { useModuleOn } from "../../shell/use-module-on.ts";
import type { RewardsViewer } from "./rewards-rules.ts";

/**
 * The signed-in member as the rewards rules read them. The module gate opens the screens only once
 * the modules are loaded, so undefined means the member may do nothing: the screens then hide what
 * changes anything, and the server refuses it either way.
 */
export function useRewardsViewer(): RewardsViewer | undefined {
  const session = useSession();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const member = session.data?.signedIn === true ? session.data.member : undefined;
  if (member === undefined || !rewardsOn) return undefined;
  return { memberId: member.id, role: member.role };
}
