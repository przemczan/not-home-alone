/** A member's feed link as kept: never its secret, only the secret's hash. */
export interface FeedLink {
  /** The link's public id, the first part of its token. */
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  /** The SHA-256 of the link's secret. */
  readonly secretHash: Uint8Array;
  /** Only the events the member takes part in, and every profile birthday. */
  readonly onlyTakingPart: boolean;
  readonly createdAt: Date;
  /** When a calendar last fetched it, kept at most every 5 minutes; null if never. */
  readonly lastFetchedAt: Date | null;
}

/** The family's feed links, at most one a member (docs/calendar/decisions/0013-ical-feed-as-built.md). */
export interface FeedLinkRepository {
  /** The link with the public id in the family, or undefined. */
  find(familyId: string, id: string): FeedLink | undefined;
  /** The member's link, or undefined with none. */
  ofMember(familyId: string, memberId: string): FeedLink | undefined;
  /** Every link of the family, in no particular order. */
  list(familyId: string): readonly FeedLink[];
  /** Keeps the link as the member's, ending any they had: run it in a transaction. */
  replace(link: FeedLink): void;
  /** Sets what the member's link holds; false when they have none. */
  setOnlyTakingPart(familyId: string, memberId: string, onlyTakingPart: boolean): boolean;
  /** Ends the member's link; false when they had none. */
  delete(familyId: string, memberId: string): boolean;
  /** Notes that a calendar fetched the link. */
  fetched(familyId: string, id: string, at: Date): void;
}
