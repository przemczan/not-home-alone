/** Who reads the family's lists: a member, or an integration session, whose `memberId` is null. */
export interface Viewer {
  readonly familyId: string;
  readonly memberId: string | null;
}

/** The signed-in member who reads or changes the lists, in their family. */
export interface Actor {
  readonly familyId: string;
  readonly memberId: string;
  readonly role: "parent" | "child";
  /** Whether the member acts as an admin now; one without a second factor yet acts as a Parent. */
  readonly isAdmin: boolean;
}
