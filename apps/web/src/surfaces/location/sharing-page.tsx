import type {
  ChangeLocationSharing,
  ChangeLocationSwitch,
  LocationSharing,
  LocationState,
  TemporaryShare,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  Icon,
  LoadingState,
  PageLayout,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  locationSharingQueryKey,
  useChangeLocationSharing,
  useChangeLocationSwitch,
  useDeleteTemporaryShare,
  useLocationReminders,
  useLocationSharing,
  useOwnConnectionsChoice,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { ChoiceNote } from "../../shell/connections/connections-told.tsx";
import { DeleteLocationHistoryDialog } from "../../shell/delete-location-history-dialog.tsx";
import { IntegrationsRow } from "./integrations-row.tsx";
import { LocationHeader } from "./location-header.tsx";
import { useOwnLocation, usesKey, type OwnLocation } from "./location-switch.ts";
import { useCanEditLocation } from "./places.ts";
import {
  MemberAvatar,
  MemberChip,
  sharingErrorText,
  TemporaryShareDialog,
  toggled,
} from "./sharing-dialogs.tsx";
import { useFormatUntil, useNameList } from "./sharing-time.ts";
import { StateCard, ViewOnlyCard } from "./state-card.tsx";
import { PauseDialog, TurnOffDialog } from "./stop-dialogs.tsx";
import { TurnOnDialog, type TurnOnFor } from "./turn-on-dialog.tsx";

/**
 * "Your location" (docs/location/spec.md#who-sees-whom): the switch, what it is used for, who sees
 * the member and whether integrations do, "Share my location for a while", whom their check-ins go
 * to, and their history. A Child without control has no switch and chooses only about the other
 * Children. The web app never sends a position; it sets the same choices the mobile app does.
 */
export function SharingPage() {
  const { t } = useTranslation("location");
  const canEdit = useCanEditLocation();
  const members = useMembers();
  const sharing = useLocationSharing();
  const reminders = useLocationReminders();
  const choice = useOwnConnectionsChoice();
  const ownLocation = useOwnLocation();

  let content;
  if (sharing.isError || members.isError) {
    content = (
      <ErrorState
        title={t("sharing.loadFailed")}
        retryLabel={t("sharing.retry")}
        retrying={sharing.isFetching || members.isFetching}
        onRetry={() => {
          void sharing.refetch();
          void members.refetch();
        }}
      />
    );
    // What uses the location is known before it can be stopped. A failed read counts as fetched, and
    // stays so while the page, once shown, reads it again.
  } else if (ownLocation === undefined || !reminders.isFetched || !choice.isFetched) {
    content = <LoadingState label={t("sharing.loading")} />;
  } else {
    content = <YourLocation ownLocation={ownLocation} canEdit={canEdit} />;
  }

  return (
    <PageLayout>
      <LocationHeader current="sharing" />
      {content}
    </PageLayout>
  );
}

type OpenDialog =
  | { readonly kind: "pause" | "off" | "temporary" | "delete-history" }
  | { readonly kind: "turn-on"; readonly turnOnFor: TurnOnFor };

function YourLocation({
  ownLocation,
  canEdit,
}: {
  readonly ownLocation: OwnLocation;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const queryClient = useQueryClient();
  const session = useSession();
  const change = useChangeLocationSharing();
  const changeSwitch = useChangeLocationSwitch();
  const deleteShare = useDeleteTemporaryShare();
  const [dialog, setDialog] = useState<OpenDialog | undefined>();
  const [goToPeople, setGoToPeople] = useState(false);
  const peopleRef = useRef<HTMLDivElement>(null);
  const { sharing, state, withoutControl, others, seeingIds, temporaryShares, now, namesOf } =
    ownLocation;
  const isChild = session.data?.signedIn === true && session.data.member.role === "child";

  useEffect(() => {
    if (!goToPeople) return undefined;
    // After the closed dialog has given the focus back.
    const timer = setTimeout(() => {
      peopleRef.current?.focus();
      setGoToPeople(false);
    });
    return () => {
      clearTimeout(timer);
    };
  }, [goToPeople]);

  const close = () => {
    setDialog(undefined);
  };
  const showPeople = () => {
    close();
    setGoToPeople(true);
  };
  const askToTurnOn = (turnOnFor: TurnOnFor) => {
    setDialog({ kind: "turn-on", turnOnFor });
  };

  /** Saves whom the member chose, on top of the settings now, as the server takes them only whole. */
  function changePeople(
    patch: Partial<Pick<ChangeLocationSharing, "shareWith" | "checkInRecipients">>,
  ): Promise<LocationSharing> {
    const current = queryClient.getQueryData<LocationSharing>(locationSharingQueryKey) ?? sharing;
    return change.mutateAsync({
      shareWith: [...current.shareWith],
      // A Child without control has no pause or stop to keep.
      pausedUntil: withoutControl || current.stopped ? null : current.pausedUntil,
      stopped: withoutControl ? false : current.stopped,
      checkInRecipients: [...current.checkInRecipients],
      ...patch,
    });
  }

  function showError(error: unknown) {
    toast.show({ tone: "danger", title: sharingErrorText(error, t) });
  }

  function togglePerson(memberId: string) {
    const turnsOn = !sharing.shareWith.includes(memberId);
    if (turnsOn && state === "off") {
      askToTurnOn({ kind: "person", memberId });
      return;
    }
    const lastOne =
      state === "on" && !turnsOn && seeingIds.length === 1 && seeingIds[0] === memberId;
    changePeople({ shareWith: toggled(sharing.shareWith, memberId) }).then(
      () => (lastOne ? showLastPersonOff() : undefined),
      showError,
    );
  }

  /** "Nobody sees you now", with what the phone still sends for, if anything. */
  function showLastPersonOff() {
    const uses = ownLocation.usesWhen(false);
    const key = usesKey(uses);
    toast.show({
      tone: "success",
      title: t("locationSwitch.lastPersonOff"),
      description:
        key === undefined
          ? t("locationSwitch.nothingNeedsIt")
          : t(`locationSwitch.used.${key}`, { count: uses.reminders }),
    });
  }

  /** Turns location off, with an Undo that puts back exactly what was. */
  async function turnOff() {
    const before: ChangeLocationSwitch = {
      to: "on",
      shareWith: [...sharing.shareWith],
      temporaryShareIds: temporaryShares.map((share) => share.id),
    };
    const { pausedUntil } = ownLocation;
    await changeSwitch.mutateAsync({ to: "off" });
    const id = toast.show({
      tone: "success",
      title: t("locationSwitch.turnOff.done"),
      action: (
        <Button
          variant="ghost"
          onClick={() => {
            toast.dismiss(id);
            const stillPaused = pausedUntil !== null && new Date(pausedUntil) > new Date();
            changeSwitch
              .mutateAsync(stillPaused ? { to: "paused", until: pausedUntil } : before)
              .catch(showError);
          }}
        >
          {t("sharing.undo")}
        </Button>
      ),
    });
  }

  function changeState(next: LocationState) {
    if (next === "on") askToTurnOn({ kind: "switch" });
    else if (next === "paused") setDialog({ kind: "pause" });
    else if (usesKey(ownLocation.uses) !== undefined) setDialog({ kind: "off" });
    // Only who sees the member stops, which Undo brings back.
    else turnOff().catch(showError);
  }

  const busy = change.isPending;
  const candidates = withoutControl ? others.filter((member) => member.role === "child") : others;
  // Paused or off, nobody sees the member now, so anyone may be picked.
  const alreadySeeing = state === "on" ? seeingIds : [];

  const left = (
    <>
      {canEdit ? <StateCard ownLocation={ownLocation} onChange={changeState} /> : <ViewOnlyCard />}
      {canEdit && !withoutControl && isChild ? (
        <Alert tone="info">{t("sharing.status.controlInfo")}</Alert>
      ) : null}
      {canEdit ? (
        <div ref={peopleRef} tabIndex={-1} className="min-w-0">
          <Card
            title={withoutControl ? t("sharing.whoSees.otherChildren") : t("yourLocation.whoSees")}
            subtitle={
              withoutControl
                ? t("sharing.whoSees.otherChildrenDescription")
                : t("sharing.whoSees.description")
            }
          >
            <div className="flex min-w-0 flex-col gap-3">
              {ownLocation.pausedUntil === null ? null : (
                <WhilePausedNote
                  ownLocation={ownLocation}
                  pausedUntil={ownLocation.pausedUntil}
                  onTurnOn={() => {
                    askToTurnOn({ kind: "switch" });
                  }}
                />
              )}
              {candidates.length === 0 ? (
                <p className="m-0 type-body-sm text-muted-foreground">
                  {withoutControl
                    ? t("sharing.whoSees.noOtherChildren")
                    : t("sharing.whoSees.nobody")}
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {candidates.map((member) => (
                    <li key={member.id} className="flex min-w-0 items-center gap-3">
                      <MemberAvatar member={member} size="md" />
                      <Switch
                        className="min-w-0 flex-1"
                        label={member.displayName}
                        description={t(`roles.${member.role}`, { ns: "accounts" })}
                        checked={sharing.shareWith.includes(member.id)}
                        disabled={busy}
                        onChange={() => {
                          togglePerson(member.id);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <IntegrationsRow
                ownLocation={ownLocation}
                onTurnOn={() => {
                  askToTurnOn({ kind: "integrations" });
                }}
              />
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );

  const right = (
    <>
      {canEdit && !withoutControl ? (
        <TemporarySharesCard
          shares={temporaryShares}
          now={now}
          namesOf={namesOf}
          ending={deleteShare.isPending}
          onEnd={(shareId) => {
            deleteShare.mutateAsync(shareId).catch(showError);
          }}
          onOpen={() => {
            setDialog({ kind: "temporary" });
          }}
        />
      ) : null}
      {canEdit ? (
        <Card title={t("sharing.checkIns.title")} subtitle={t("sharing.checkIns.description")}>
          {others.length === 0 ? (
            <p className="m-0 type-body-sm text-muted-foreground">{t("sharing.whoSees.nobody")}</p>
          ) : (
            <div
              role="group"
              aria-label={t("sharing.checkIns.title")}
              className="flex flex-wrap gap-2"
            >
              {others.map((member) => (
                <MemberChip
                  key={member.id}
                  member={member}
                  selected={sharing.checkInRecipients.includes(member.id)}
                  disabled={busy}
                  onToggle={() => {
                    changePeople({
                      checkInRecipients: toggled(sharing.checkInRecipients, member.id),
                    }).catch(showError);
                  }}
                />
              ))}
            </div>
          )}
        </Card>
      ) : null}
      <Card
        title={t("sharing.history.title")}
        subtitle={
          sharing.historyDays === 0
            ? t("sharing.history.keptNewestOnly")
            : t("sharing.history.kept", { count: sharing.historyDays })
        }
      >
        <Button
          variant="danger-ghost"
          className="border-destructive"
          iconLeft={<Icon name="trash-2" size={14} />}
          onClick={() => {
            setDialog({ kind: "delete-history" });
          }}
        >
          {t("sharing.history.delete")}
        </Button>
      </Card>
    </>
  );

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">{left}</div>
        <div className="flex min-w-0 flex-col gap-4">{right}</div>
      </div>
      {dialog?.kind === "turn-on" ? (
        <TurnOnDialog ownLocation={ownLocation} turnOnFor={dialog.turnOnFor} onClose={close} />
      ) : null}
      {dialog?.kind === "pause" ? (
        <PauseDialog
          ownLocation={ownLocation}
          onPause={(until) =>
            changeSwitch.mutateAsync({ to: "paused", until: until.toISOString() })
          }
          onShowPeople={showPeople}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "off" ? (
        <TurnOffDialog
          ownLocation={ownLocation}
          onTurnOff={turnOff}
          onShowPeople={showPeople}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "temporary" ? (
        <TemporaryShareDialog
          candidates={others.filter((member) => !alreadySeeing.includes(member.id))}
          seeingNames={namesOf(alreadySeeing)}
          onTurnOnFirst={
            state === "on"
              ? undefined
              : (share) => {
                  askToTurnOn({ kind: "share", share });
                }
          }
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "delete-history" ? (
        <DeleteLocationHistoryDialog
          memberId={ownLocation.viewerId}
          title={t("sharing.deleteDialog.title")}
          body={t("sharing.deleteDialog.body")}
          onClose={close}
          onDeleted={() => {
            toast.show({ tone: "success", title: t("sharing.history.deleted") });
          }}
        />
      ) : null}
    </>
  );
}

/** What is chosen in a pause starts after it, or now by turning on. */
function WhilePausedNote({
  ownLocation,
  pausedUntil,
  onTurnOn,
}: {
  readonly ownLocation: OwnLocation;
  readonly pausedUntil: string;
  readonly onTurnOn: () => void;
}) {
  const { t } = useTranslation("location");
  const formatUntil = useFormatUntil(ownLocation.now);
  return (
    <ChoiceNote
      icon="circle-pause"
      title={t("locationSwitch.pausedUntil", { time: formatUntil(pausedUntil) })}
      action={
        <Button variant="secondary" onClick={onTurnOn}>
          {t("locationSwitch.turnOn.confirmNow")}
        </Button>
      }
    >
      {t("locationSwitch.whilePaused")}
    </ChoiceNote>
  );
}

/** The member's temporary shares that haven't ended, each to end now, and the way to start one. */
function TemporarySharesCard({
  shares,
  now,
  namesOf,
  ending,
  onEnd,
  onOpen,
}: {
  readonly shares: readonly TemporaryShare[];
  readonly now: Date;
  readonly namesOf: (ids: readonly string[]) => string[];
  readonly ending: boolean;
  readonly onEnd: (shareId: string) => void;
  readonly onOpen: () => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const formatUntil = useFormatUntil(now);
  return (
    <Card
      title={t("sharing.temporary.title")}
      subtitle={t("sharing.temporary.description")}
      footer={
        <Button
          variant="secondary"
          fullWidth
          iconLeft={<Icon name="timer" size={14} />}
          onClick={onOpen}
        >
          {t("sharing.temporary.open")}
        </Button>
      }
    >
      {shares.length === 0 ? null : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shares.map((share) => {
            const names = nameList(namesOf(share.memberIds));
            return (
              <li key={share.id} className="flex min-w-0 items-center gap-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="type-label text-foreground wrap-anywhere">{names}</span>
                  <span className="type-body-sm text-muted-foreground">
                    {share.until === null
                      ? t("sharing.temporary.untilStopped")
                      : t("sharing.temporary.until", { time: formatUntil(share.until) })}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={t("sharing.temporary.endLabel", { names })}
                  disabled={ending}
                  onClick={() => {
                    onEnd(share.id);
                  }}
                >
                  {t("sharing.temporary.end")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
