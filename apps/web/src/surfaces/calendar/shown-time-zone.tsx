import { Switch } from "@nothomealone/design-system";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import { deviceTimeZone, zoneName } from "./time.ts";

/**
 * Whether the member switched to family time, for as long as the page stays open: a choice of the
 * moment, never a setting the server keeps.
 */
let familyTimeChosen = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function chooseFamilyTime(chosen: boolean): void {
  familyTimeChosen = chosen;
  for (const listener of listeners) listener();
}

const readChoice = () => familyTimeChosen;

/** The zone the calendar's screens show times in, and why. */
export interface ShownTimeZone {
  /** The zone times are shown in: the device's, or the family's once the member switched. */
  readonly shown: string;
  readonly device: string;
  /** The family's zone, undefined until the session loads. */
  readonly family: string | undefined;
  /** Whether the device's zone differs from the family's, so the note shows. */
  readonly differs: boolean;
  /** Whether family time is shown. */
  readonly familyTime: boolean;
  readonly setFamilyTime: (chosen: boolean) => void;
}

/**
 * Screens show times in the device's zone; when that differs from the family's, the member may
 * switch to family time (docs/calendar/spec.md › Time zones).
 */
export function useShownTimeZone(): ShownTimeZone {
  const session = useSession();
  const chosen = useSyncExternalStore(subscribe, readChoice);
  const device = deviceTimeZone();
  const family = session.data?.signedIn === true ? session.data.family.timeZone : undefined;
  const differs = family !== undefined && family !== device;
  const familyTime = differs && chosen;
  return {
    shown: familyTime ? family : device,
    device,
    family,
    differs,
    familyTime,
    setFamilyTime: chooseFamilyTime,
  };
}

/**
 * "Times in New York time", with a switch to family time and back, shown only while the device's
 * zone differs from the family's.
 */
export function TimeZoneNote() {
  const { t } = useTranslation("calendar");
  const zone = useShownTimeZone();
  if (!zone.differs) return null;
  return (
    <Switch
      size="sm"
      label={t("zone.showFamilyTime")}
      description={t("zone.timesIn", { zone: zoneName(zone.shown) })}
      checked={zone.familyTime}
      onChange={zone.setFamilyTime}
    />
  );
}
