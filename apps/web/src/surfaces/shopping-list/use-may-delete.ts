import { useSession } from "../../api/session.ts";

/**
 * Answers whether the signed-in member may delete an item or a list by who added or made it: they
 * did, or they are a Parent or an admin (docs/shopping-list/spec.md › Who may do what). Edit on
 * the module is checked apart.
 */
export function useMayDeleteOf(): (ownerId: string) => boolean {
  const session = useSession();
  const me = session.data?.signedIn === true ? session.data.member : undefined;
  return (ownerId) => me !== undefined && (me.id === ownerId || me.role === "parent" || me.isAdmin);
}

/** Whether the signed-in member may delete an item or a list `ownerId` added or made. */
export function useMayDelete(ownerId: string): boolean {
  return useMayDeleteOf()(ownerId);
}
