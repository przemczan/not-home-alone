import type { SwitchNotice } from "../domain/switch-upgrade.ts";

export interface MemberSwitchNotice extends SwitchNotice {
  readonly memberId: string;
}

/**
 * What the upgrade to the one switch still has to do
 * (docs/location/decisions/0012-one-location-switch.md#what-the-update-does).
 */
export interface SwitchUpgradeRepository {
  isToUpgrade(familyId: string): boolean;
  upgraded(familyId: string): void;
  /** The members who are still to be told what it changed for them. */
  noticesToTell(familyId: string): readonly MemberSwitchNotice[];
  addNotice(familyId: string, notice: MemberSwitchNotice): void;
  told(familyId: string, memberId: string): void;
}
