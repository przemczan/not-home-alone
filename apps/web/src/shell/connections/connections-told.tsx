import type { ConnectionsChoice, MemberAtPlaceState } from "@nothomealone/contracts";
import { Icon, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { usePlaceNames } from "../place-names.ts";

/** A lasting fact under a switch, set in from it, with an action at its end where one helps. */
export function ChoiceNote({
  icon,
  title,
  action,
  children,
}: {
  readonly icon: IconName;
  readonly title?: string;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-muted px-3 py-2.5">
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-2.5">
        <Icon name={icon} size={16} className="mt-0.5 flex-none text-muted-foreground" />
        <div className="min-w-0 type-body-sm text-foreground wrap-anywhere">
          {title === undefined ? null : <p className="m-0 font-semibold">{title}</p>}
          {children === undefined ? null : <p className="m-0">{children}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/**
 * What connections are told now of a member whose position is known: the ticked places they are at,
 * and any place that position isn't precise enough for.
 */
export function ConnectionsToldNow({
  choice: { places, told },
}: {
  readonly choice: ConnectionsChoice;
}) {
  const { t } = useTranslation("location");
  const placeNames = usePlaceNames();
  if (told === null || told.length === 0) return null;
  const namesOf = (state: MemberAtPlaceState) =>
    places
      .filter(({ id }) => told.some((each) => each.placeId === id && each.state === state))
      .map(({ name }) => name);
  const at = namesOf("at");
  const unknown = namesOf("unknown");

  let now: string | undefined;
  if (at.length > 0) now = t("connectionsKnow.at", { places: placeNames(at) });
  else if (unknown.length === told.length) now = undefined;
  else if (unknown.length > 0) now = t("connectionsKnow.atNoneOfOthers");
  else if (told.length === 1) now = t("connectionsKnow.notAtPlace");
  else now = t("connectionsKnow.atNone");

  return (
    <ChoiceNote icon="map-pin">
      {unknown.length === 0
        ? null
        : `${t("connectionsKnow.notPrecise", { places: placeNames(unknown), count: unknown.length })} `}
      {now === undefined ? null : (
        <>
          {t("connectionsKnow.now")} <strong>{now}</strong>
        </>
      )}
    </ChoiceNote>
  );
}
