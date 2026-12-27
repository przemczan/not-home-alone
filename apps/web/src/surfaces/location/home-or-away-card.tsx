import { notificationsChangedEvent, type HomeOrAwayChoice } from "@nothomealone/contracts";
import {
  Alert,
  Card,
  ErrorState,
  Icon,
  LoadingState,
  Switch,
  type IconName,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useOwnHomeOrAway, useSetOwnHomeOrAway } from "../../api/location.ts";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { placesPath } from "./paths.ts";
import { useMayMarkHome } from "./places.ts";
import { useNameList } from "./sharing-time.ts";

/**
 * "Connections may know when I'm home", off until chosen, naming every connection that would know
 * and saying what they are told now (docs/integrations/home-assistant.md#who-chooses). A Child
 * without control sees it, and can't change it.
 */
export function HomeOrAwayCard() {
  const { t } = useTranslation("location");
  const choice = useOwnHomeOrAway();
  // A Parent's change, a connection added and control passing are each told in a notification.
  useLiveEvent(notificationsChangedEvent.type, () => void choice.refetch());

  const failed = (
    <ErrorState
      title={t("homeOrAway.loadFailed")}
      retryLabel={t("homeOrAway.retry")}
      retrying={choice.isFetching}
      onRetry={() => void choice.refetch()}
    />
  );
  let content: ReactNode;
  if (choice.data !== undefined) {
    // What was told when it last loaded may be wrong by now, so a failed read takes its place.
    content = <Choice choice={choice.data} notRead={choice.isError ? failed : undefined} />;
  } else if (choice.isError) {
    content = failed;
  } else {
    content = <LoadingState label={t("homeOrAway.loading")} />;
  }
  return <Card title={t("homeOrAway.title")}>{content}</Card>;
}

function Choice({
  choice,
  notRead,
}: {
  readonly choice: HomeOrAwayChoice;
  readonly notRead: ReactNode;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const setChoice = useSetOwnHomeOrAway();
  const { connectionsMayKnow, connections } = choice;
  const parentDecides = choice.decidedBy === "parent";
  const told =
    connections.length === 0
      ? t("homeOrAway.nobodyAsks")
      : t("homeOrAway.told", {
          names: nameList(connections.map((connection) => connection.name)),
          count: connections.length,
        });
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Switch
        label={t("homeOrAway.own")}
        description={`${t("homeOrAway.learn")} ${told}`}
        checked={connectionsMayKnow}
        disabled={parentDecides || setChoice.isPending}
        onChange={(next) => {
          setChoice.mutate(next);
        }}
      />
      {parentDecides ? <Line icon="lock">{t("homeOrAway.parentDecides")}</Line> : null}
      {!parentDecides && setChoice.isError && setChoice.variables !== connectionsMayKnow ? (
        <Alert tone="danger">
          {connectionsMayKnow ? t("homeOrAway.stillOn") : t("homeOrAway.stillOff")}
        </Alert>
      ) : null}
      {connectionsMayKnow ? (notRead ?? <ToldNow choice={choice} />) : null}
    </div>
  );
}

/** What connections are told right now, and why when it is `unknown`. */
function ToldNow({ choice: { state, unknownBecause } }: { readonly choice: HomeOrAwayChoice }) {
  const { t } = useTranslation("location");
  const mayMarkHome = useMayMarkHome();
  if (state === "home" || state === "away") {
    return <Line icon="house">{t(`homeOrAway.now.${state}`)}</Line>;
  }
  if (unknownBecause === null) return null;
  return (
    <Line icon="circle-help">
      {t(`homeOrAway.unknown.${unknownBecause}`)}
      {unknownBecause === "no-home" ? (
        <>
          {" "}
          <Link
            to={placesPath}
            className="relative hit-area text-indicator underline hover:text-foreground"
          >
            {mayMarkHome ? t("homeOrAway.chooseHome") : t("homeOrAway.parentChoosesHome")}
          </Link>
        </>
      ) : null}
    </Line>
  );
}

/** A lasting fact under the switch, set in from it. */
function Line({ icon, children }: { readonly icon: IconName; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-md bg-muted px-3 py-2.5">
      <Icon name={icon} size={16} className="mt-0.5 flex-none text-muted-foreground" />
      <p className="m-0 min-w-0 type-body-sm text-foreground wrap-anywhere">{children}</p>
    </div>
  );
}
