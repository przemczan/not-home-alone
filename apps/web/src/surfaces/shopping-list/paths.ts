import { SHOPPING_LIST_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The lists screen. */
export const listsPath: string = `/${SHOPPING_LIST_MODULE_KEY}`;

/** One list's screen. */
export function listPath(listId: string): string {
  return `${listsPath}/${encodeURIComponent(listId)}`;
}

/** The family's category order. */
export const categoryOrderPath: string = `${listsPath}/categories`;

/** The family's favourites and history. */
export const historyPath: string = `${listsPath}/history`;
