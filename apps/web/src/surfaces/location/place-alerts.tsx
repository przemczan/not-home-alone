import type { Member, Place, PlaceAlert } from "@nothomealone/contracts";
import { Alert, Avatar, ErrorState, Switch, cn } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useLocationPlaceAlerts, useSetLocationPlaceAlerts } from "../../api/location.ts";

/** A member the caller may be told about, and whether they share with the caller now. */
export interface AlertPerson {
  readonly member: Member;
  readonly name: string;
  readonly sharesNow: boolean;
}

type Change = "onArrive" | "onLeave";

/** The caller's whole list with one switch changed; a place and person with neither on drops out. */
function changed(
  alerts: readonly PlaceAlert[],
  placeId: string,
  memberId: string,
  field: Change,
  on: boolean,
): PlaceAlert[] {
  const current = alerts.find((alert) => alert.placeId === placeId && alert.memberId === memberId);
  const next = {
    placeId,
    memberId,
    onArrive: current?.onArrive ?? false,
    onLeave: current?.onLeave ?? false,
    [field]: on,
  };
  const others = alerts.filter((alert) => alert !== current);
  return next.onArrive || next.onLeave ? [...others, next] : others;
}

/**
 * "Your alerts" (4.3): per person who may be told about, arrive and leave. A member who doesn't
 * share with the caller now is greyed and says so; their switches still work, as the server keeps
 * the alert and sends it once they share again.
 */
export function PlaceAlerts({
  place,
  people,
}: {
  readonly place: Place;
  readonly people: readonly AlertPerson[];
}) {
  const { t } = useTranslation("location");
  const alerts = useLocationPlaceAlerts();
  const setAlerts = useSetLocationPlaceAlerts();
  const list = alerts.data?.alerts;
  const titleId = "location-place-alerts";

  function toggle(memberId: string, field: Change, on: boolean) {
    setAlerts.save((latest) => changed(latest, place.id, memberId, field, on));
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 px-4 pb-4">
      <div>
        <h3 id={titleId} className="m-0 type-label text-foreground">
          {t("places.alerts.title")}
        </h3>
        <p className="m-0 type-body-sm text-muted-foreground">{t("places.alerts.description")}</p>
      </div>
      {list === undefined && alerts.error !== null ? (
        <ErrorState
          title={t("places.alerts.loadFailed")}
          onRetry={() => void alerts.refetch()}
          retryLabel={t("places.retry")}
          retrying={alerts.isFetching}
        />
      ) : people.length === 0 ? (
        <p className="m-0 type-body-sm text-muted-foreground">{t("places.alerts.nobody")}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="type-caption text-muted-foreground">
              <th scope="col" className="py-1 text-left font-normal">
                {t("places.alerts.person")}
              </th>
              <th scope="col" className="w-20 py-1 text-center font-normal">
                {t("places.alerts.arrives")}
              </th>
              <th scope="col" className="w-20 py-1 text-center font-normal">
                {t("places.alerts.leaves")}
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map(({ member, name, sharesNow }) => {
              const alert = list?.find(
                (each) => each.placeId === place.id && each.memberId === member.id,
              );
              return (
                <tr key={member.id}>
                  <th scope="row" className="py-1.5 text-left font-normal">
                    <span
                      className={cn("flex min-w-0 items-center gap-3", !sharesNow && "opacity-60")}
                    >
                      <Avatar
                        name={name}
                        color={member.colour}
                        size="sm"
                        className={cn(!sharesNow && "grayscale")}
                        {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-foreground">{name}</span>
                        {!sharesNow && (
                          <span className="block type-caption text-muted-foreground">
                            {t("places.alerts.notSharing")}
                          </span>
                        )}
                      </span>
                    </span>
                  </th>
                  <td className="text-center">
                    <Switch
                      aria-label={t("places.alerts.arrivesLabel", { name, place: place.name })}
                      checked={alert?.onArrive ?? false}
                      disabled={list === undefined}
                      onChange={(on) => {
                        toggle(member.id, "onArrive", on);
                      }}
                    />
                  </td>
                  <td className="text-center">
                    <Switch
                      aria-label={t("places.alerts.leavesLabel", { name, place: place.name })}
                      checked={alert?.onLeave ?? false}
                      disabled={list === undefined}
                      onChange={(on) => {
                        toggle(member.id, "onLeave", on);
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {setAlerts.error !== null && <Alert tone="danger">{t("places.alerts.saveFailed")}</Alert>}
    </section>
  );
}
