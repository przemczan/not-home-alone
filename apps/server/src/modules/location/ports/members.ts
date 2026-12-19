import type { LocationMember } from "../domain/who-sees-whom.ts";

/** A member of the family as location names them: never a removed one. */
export interface NamedLocationMember extends LocationMember {
  readonly displayName: string;
}

/** The family's members who aren't removed, with their permission on location now. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): NamedLocationMember | undefined;
  /** Every member who isn't removed, in no particular order. */
  list(): readonly NamedLocationMember[];
}
