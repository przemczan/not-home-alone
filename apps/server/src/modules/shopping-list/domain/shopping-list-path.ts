/** A list's address in the web app. */
export function shoppingListPath(listId: string): string {
  return `/shopping-list/${encodeURIComponent(listId)}`;
}
