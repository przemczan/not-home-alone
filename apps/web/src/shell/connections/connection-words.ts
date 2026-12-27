import { problemTypes, type Connection } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { localDay } from "../format-moment.ts";
import type { WebSurface } from "../surfaces.ts";

/** The abilities in the order the screen names them. */
export const abilities = ["sendNotifications", "createTasks", "knowWhoIsHome"] as const;

/** A module's name as the navigation shows it, by its key. */
export type ModuleName = (key: string) => string;

export function useModuleName(surfaces: readonly WebSurface[]): ModuleName {
  const { t } = useTranslation();
  return (key) => {
    const surface = surfaces.find((candidate) => candidate.key === key);
    return surface === undefined ? key : t(surface.navLabelKey);
  };
}

/** The names of the modules a connection may reach, or undefined for none. */
export function reachedModules(
  { modules }: Connection,
  moduleName: ModuleName,
): string | undefined {
  const reached = modules.filter(({ permission }) => permission !== "none");
  return reached.length === 0 ? undefined : reached.map(({ key }) => moduleName(key)).join(", ");
}

/** A date as "3 December", with the year when it isn't this one. */
export function useFormatDate(): (iso: string) => string {
  const { i18n } = useTranslation();
  return (iso) => {
    const date = new Date(iso);
    return new Intl.DateTimeFormat(i18n.language, {
      day: "numeric",
      month: "long",
      ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
    }).format(date);
  };
}

/** Since when something fails, to follow "since": "08:15" for today, else "3 December". */
export function useFormatSince(): (iso: string) => string {
  const { i18n } = useTranslation();
  const formatDate = useFormatDate();
  return (iso) => {
    const since = new Date(iso);
    return localDay(since) === localDay(new Date())
      ? new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(since)
      : formatDate(iso);
  };
}

/** When a connection was last used, as "2 minutes ago", "today at 08:10" or "3 December". */
export function useFormatLastUsed(): (iso: string) => string {
  const { t, i18n } = useTranslation();
  const formatDate = useFormatDate();
  return (iso) => {
    const used = new Date(iso);
    const now = new Date();
    const minutesAgo = Math.max(0, Math.floor((now.getTime() - used.getTime()) / 60_000));
    if (minutesAgo < 60) {
      const relative = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
      return minutesAgo === 0
        ? relative.format(0, "second")
        : relative.format(-minutesAgo, "minute");
    }
    if (localDay(used) !== localDay(now)) return formatDate(iso);
    const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(used);
    return t("settings.integrations.todayAt", { time });
  };
}

/** The `common` key of the words for a change that failed, such as to a connection ended since. */
export function connectionErrorKey(error: unknown): string {
  switch (problemTypeOf(error)) {
    case problemTypes.notFound:
      return "settings.integrations.alreadyEnded";
    case problemTypes.recentSignInRequired:
      return "settings.integrations.confirmNeeded";
    default:
      return commonErrorKey(error);
  }
}
