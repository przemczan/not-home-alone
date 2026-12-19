/** The signed-in member who reads or changes their sharing, in their family. */
export interface Actor {
  readonly familyId: string;
  readonly memberId: string;
  readonly role: "parent" | "child";
  /** Whether the session is on a shared device, which can't switch sharing on. */
  readonly sharedDevice: boolean;
}
