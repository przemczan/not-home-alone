/**
 * The families whose admins are still to be told that home or away ended with the update
 * (docs/integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user).
 */
export interface HomeOrAwayEndingRepository {
  isToTell(familyId: string): boolean;
  told(familyId: string): void;
}
