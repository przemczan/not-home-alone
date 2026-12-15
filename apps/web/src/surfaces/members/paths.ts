/** The tabs of the members list, in their order. */
export const membersTabs = ["members", "invitations"] as const;
export type MembersTab = (typeof membersTabs)[number];

/** The tabs of a member's page, in their order. */
export const memberTabs = ["profile", "permissions", "sign-in", "access"] as const;
export type MemberTab = (typeof memberTabs)[number];

/** A members screen's search: the tab it shows, left out for its first. */
export interface TabSearch {
  readonly tab?: string;
}

/**
 * Reads a members screen's search. Only a non-empty `tab` is kept, and the page checks it against
 * the tabs the viewer may see, so a hand-typed address shows the first tab rather than failing.
 */
export function validateTabSearch(search: Record<string, unknown>): TabSearch {
  const tab = search["tab"];
  return typeof tab === "string" && tab !== "" ? { tab } : {};
}

/** The tab asked for when the viewer may see it, else the first they may. */
export function shownTab<Tab extends string>(
  asked: string | undefined,
  shown: readonly Tab[],
): Tab | undefined {
  return shown.find((tab) => tab === asked) ?? shown[0];
}

/** The members list on the tab, its first tab without a search. */
export function membersHref(tab: MembersTab): string {
  return tab === "members" ? "/members" : `/members?tab=${tab}`;
}

/** A member's page on the tab. */
export function memberHref(memberId: string, tab: MemberTab): string {
  return `/members/${encodeURIComponent(memberId)}?tab=${tab}`;
}
