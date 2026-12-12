/** The signed-in member who reads or changes the lists, in their family. */
export interface Actor {
  readonly familyId: string;
  readonly memberId: string;
}
