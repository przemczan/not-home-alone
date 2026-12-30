import { randomUUID } from "node:crypto";
import type { Place, UploadedPosition, UploadPositionsResult } from "@nothomealone/contracts";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { Reminder } from "../../domain/reminders.ts";
import { defaultSharingSettings } from "../../domain/who-sees-whom.ts";
import { SqliteReminderRepository } from "../sqlite/sqlite-reminder-repositories.ts";
import { SqliteSharingSettingsRepository } from "../sqlite/sqlite-sharing-settings-repository.ts";
import {
  answered,
  call,
  expectStatus,
  locationFamily,
  type LocationFamily,
  type Sender,
} from "./location-routes.fixtures.ts";

// Helpers the tests of reminders at a place share.

export const MINUTE_MS = 60 * 1000;
export const SHOP = { name: "Shop", latitude: 52.2297, longitude: 21.0122, icon: "shopping" };
export const AWAY = { latitude: 52.3, longitude: 21.0122 };

export interface RemindersFamily extends LocationFamily {
  /** Shares with nobody at first. */
  readonly dad: SignedInTestMember;
  readonly dadApp: Sender;
  readonly mum: SignedInTestMember;
  readonly shop: Place;
}

export async function remindersFamily(
  ports?: (platform: ModulePlatform) => Partial<ModulePlatform>,
): Promise<RemindersFamily> {
  const family = await locationFamily(ports === undefined ? {} : { ports });
  const dad = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
  const mum = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const dadApp = { bearer: await family.signInApp(dad) };
  const shop = await answered<Place>(
    call(family, mum, { method: "POST", url: "/api/v1/location/places", payload: SHOP }),
    201,
  );
  return { ...family, dad, dadApp, mum, shop };
}

export function setReminder(
  family: RemindersFamily,
  owner: SignedInTestMember,
  subject: SignedInTestMember,
  given: Partial<Reminder> = {},
): void {
  new SqliteReminderRepository(family.database.db).add(family.familyId, {
    id: randomUUID(),
    ownerId: owner.member.id,
    subjectId: subject.member.id,
    text: "Buy batteries",
    when: "arrive",
    place: { kind: "place", placeId: family.shop.id },
    repeat: "once",
    link: null,
    status: "set",
    setAt: family.clock.now(),
    lastCameAt: null,
    notYetToldPlaceId: null,
    ...given,
  });
}

/** Turns the member's location On from now, whoever sees them. */
export function turnLocationOn(family: RemindersFamily, { member }: SignedInTestMember): void {
  const settings = new SqliteSharingSettingsRepository(family.database.db);
  settings.save(family.familyId, {
    ...(settings.find(family.familyId, member.id) ?? defaultSharingSettings(member.id)),
    pausedUntil: null,
    stopped: false,
    onSince: family.clock.now(),
  });
}

export function pass(family: LocationFamily, minutes: number): void {
  family.clock.set(new Date(family.clock.now().getTime() + minutes * MINUTE_MS));
}

export function fix(
  family: LocationFamily,
  at: { readonly latitude: number; readonly longitude: number },
  minutesAgo = 0,
): UploadedPosition {
  return {
    id: randomUUID(),
    recordedAt: new Date(family.clock.now().getTime() - minutesAgo * MINUTE_MS).toISOString(),
    latitude: at.latitude,
    longitude: at.longitude,
    accuracyM: 12,
    mode: "still",
    batteryPercent: 80,
  };
}

export async function upload(
  family: RemindersFamily,
  positions: readonly UploadedPosition[],
): Promise<UploadPositionsResult> {
  return answered(
    call(family, family.dadApp, {
      method: "POST",
      url: "/api/v1/location/positions",
      payload: { positions },
    }),
  );
}

export async function shareWith(
  family: RemindersFamily,
  members: readonly SignedInTestMember[],
): Promise<void> {
  await expectStatus(
    call(family, family.dad, {
      method: "PUT",
      url: "/api/v1/location/sharing",
      payload: {
        shareWith: members.map((each) => each.member.id),
        pausedUntil: null,
        stopped: false,
        checkInRecipients: [],
      },
    }),
    200,
  );
}
