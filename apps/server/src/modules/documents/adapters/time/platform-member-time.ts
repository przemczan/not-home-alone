import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { zonedTime } from "../../../../platform/zoned-time.ts";
import { dayIn } from "../../domain/calendar-day.ts";
import type { MemberTime } from "../../ports/member-time.ts";

/** Reads a member's time zone from the platform, on the connection a change's transaction shares. */
export class PlatformMemberTime implements MemberTime {
  readonly #platform: Pick<ModulePlatform, "timeZones" | "clock" | "database">;

  constructor(platform: Pick<ModulePlatform, "timeZones" | "clock" | "database">) {
    this.#platform = platform;
  }

  today(memberId: string): string {
    return dayIn(this.#zoneOf(memberId), this.#platform.clock.now());
  }

  momentAt(day: string, hour: number, memberId: string): Date {
    return zonedTime(day, hour, this.#zoneOf(memberId));
  }

  #zoneOf(memberId: string): string {
    const { timeZones, database } = this.#platform;
    return timeZones.ofMember(database.db, memberId);
  }
}
