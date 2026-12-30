/** What a member let connections know. */
export interface ConnectionsConsent {
  /** Whether connections may know which ticked places they are at. */
  readonly mayKnow: boolean;
  /** Since when they may; null while they may not, and for a yes from before location 0012. */
  readonly mayKnowSince: Date | null;
  /** Since when their phone may send for it without sharing; null while it may not. */
  readonly withoutSharingSince: Date | null;
}

/** Each member's choice whether connections may know, off until chosen, `location_sharing`. */
export interface ConnectionsChoiceRepository {
  of(familyId: string, memberId: string): ConnectionsConsent;
  /** The members who let connections know; a member who never chose isn't among them. */
  chosenBy(familyId: string): ReadonlySet<string>;
  /** A yes that covers only times when someone sees the member is to be asked about, once. */
  save(familyId: string, memberId: string, consent: ConnectionsConsent): void;
  /** Whether the member is still to be asked to extend their yes to when nobody sees them. */
  isToAsk(familyId: string, memberId: string): boolean;
  /** Records that the member was asked. */
  asked(familyId: string, memberId: string): void;
}
