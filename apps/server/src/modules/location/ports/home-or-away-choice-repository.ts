/**
 * Each member's choice "Connections may know when I'm home", off until chosen, `location_sharing`.
 */
export interface HomeOrAwayChoiceRepository {
  /** The members who chose it; a member who never did isn't among them. */
  chosenBy(familyId: string): ReadonlySet<string>;
  save(familyId: string, memberId: string, connectionsMayKnow: boolean): void;
}
