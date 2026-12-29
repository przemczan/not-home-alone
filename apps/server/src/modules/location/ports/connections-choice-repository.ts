/** What a member let connections know. */
export interface ConnectionsConsent {
  /** Whether connections may know which ticked places they are at. */
  readonly mayKnow: boolean;
  /** Since when their phone may send for it without sharing; null while it may not. */
  readonly withoutSharingSince: Date | null;
}

/** Each member's choice whether connections may know, off until chosen, `location_sharing`. */
export interface ConnectionsChoiceRepository {
  of(familyId: string, memberId: string): ConnectionsConsent;
  /** The members who let connections know; a member who never chose isn't among them. */
  chosenBy(familyId: string): ReadonlySet<string>;
  save(familyId: string, memberId: string, consent: ConnectionsConsent): void;
  /** The members the upgrade to 0008 left to be asked, once, about sending without sharing. */
  toAsk(familyId: string): readonly string[];
  /** Records that each of them was asked, or needn't be. */
  asked(familyId: string): void;
}
