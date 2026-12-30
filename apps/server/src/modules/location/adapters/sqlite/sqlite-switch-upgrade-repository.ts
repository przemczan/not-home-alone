import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type {
  MemberSwitchNotice,
  SwitchUpgradeRepository,
} from "../../ports/switch-upgrade-repository.ts";
import { locationSwitchNotices, locationSwitchUpgrades } from "./schema.ts";

export class SqliteSwitchUpgradeRepository implements SwitchUpgradeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  isToUpgrade(familyId: string): boolean {
    return (
      this.#db
        .select()
        .from(locationSwitchUpgrades)
        .where(eq(locationSwitchUpgrades.familyId, familyId))
        .get() !== undefined
    );
  }

  upgraded(familyId: string): void {
    this.#db
      .delete(locationSwitchUpgrades)
      .where(eq(locationSwitchUpgrades.familyId, familyId))
      .run();
  }

  noticesToTell(familyId: string): readonly MemberSwitchNotice[] {
    return this.#db
      .select({
        memberId: locationSwitchNotices.memberId,
        news: locationSwitchNotices.news,
        reminders: locationSwitchNotices.reminders,
        integrations: locationSwitchNotices.integrations,
      })
      .from(locationSwitchNotices)
      .where(eq(locationSwitchNotices.familyId, familyId))
      .all();
  }

  addNotice(familyId: string, notice: MemberSwitchNotice): void {
    this.#db
      .insert(locationSwitchNotices)
      .values({ familyId, ...notice })
      .run();
  }

  told(familyId: string, memberId: string): void {
    this.#db
      .delete(locationSwitchNotices)
      .where(
        and(
          eq(locationSwitchNotices.familyId, familyId),
          eq(locationSwitchNotices.memberId, memberId),
        ),
      )
      .run();
  }
}
