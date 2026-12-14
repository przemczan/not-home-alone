import { useSession } from "../../api/session.ts";

/**
 * Whether the signed-in member may delete an item or a list `ownerId` added or made: they did, or
 * they are a Parent or an admin (docs/shopping-list/spec.md › Who may do what). Edit on the module
 * is checked apart.
 */
export function useMayDelete(ownerId: string): boolean {
  const session = useSession();
  if (session.data?.signedIn !== true) return false;
  const me = session.data.member;
  return me.id === ownerId || me.role === "parent" || me.isAdmin;
}
