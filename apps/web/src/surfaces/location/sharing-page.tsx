import {
  LOCATION_MODULE_KEY,
  type ChangeLocationSharing,
  type LocationSharing,
  type Member,
  type Role,
  type TemporaryShare,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  cn,
  ErrorState,
  Icon,
  LoadingState,
  PageLayout,
  Switch,
  useToast,
  type IconName,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  locationConnectionsQueryKey,
  locationRemindersQueryKey,
  locationSharingQueryKey,
  MAX_TIMER_MS,
  useChangeLocationSharing,
  useDeleteTemporaryShare,
  useLocationSharing,
  useOwnConnectionsChoice,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useModules } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { DeleteLocationHistoryDialog } from "../../shell/delete-location-history-dialog.tsx";
import { ConnectionsCard } from "./connections-card.tsx";
import {
  mayKnowWithoutSharing,
  sendsForConnections,
  type SendsForConnections,
} from "./connections-choice.ts";
import { LocationHeader } from "./location-header.tsx";
import { OwnLocationSwitch, useOwnLocation, type OwnLocation } from "./own-location.tsx";
import { PauseGoesOn } from "./pause-goes-on.tsx";
import {
  MemberAvatar,
  MemberChip,
  PauseDialog,
  sharingErrorText,
  TemporaryShareDialog,
} from "./sharing-dialogs.tsx";
import { useFormatUntil, useNameList } from "./sharing-time.ts";
import { useClock } from "./use-clock.ts";

/** The member reading the page, as the page needs them. */
interface Viewer {
  readonly id: string;
  readonly role: Role;
}

/**
 * The Sharing tab (docs/location/spec.md#who-sees-whom): whom the member shares with, a pause or
 * a stop, what connections know of them, "Share my location for a while", whom their check-ins go to,
 * and their history. A Child without control shares with every Parent and
 * chooses only about the other Children. The web app never sends a position; it sets the same choices
 * the Android app does.
 */
export function SharingPage() {
  const { t } = useTranslation("location");
  const session = useSession();
  const modules = useModules();
  const members = useMembers();
  const sharing = useLocationSharing();
  const viewer = session.data?.signedIn === true ? session.data.member : undefined;
  const permission = modules.data?.modules.find(
    (module) => module.key === LOCATION_MODULE_KEY,
  )?.permission;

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
  } else if (!sharing.isSuccess || !members.isSuccess || viewer === undefined) {
    content = <LoadingState label={t("sharing.loading")} />;
  } else {
    content = (
      <SharingSettings
        viewer={viewer}
        sharing={sharing.data}
        members={members.data.members}
        canEdit={permission === "edit"}
      />
    );
  }

  return (
    <PageLayout>
      <LocationHeader current="sharing" />
      {content}
    </PageLayout>
  );
}

/**
 * Renders again when the member's pause or one of their temporary shares ends, and reads the
 * settings again then, as the server drops what ended.
 */
function useNow(sharing: LocationSharing): Date {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const ends = [
    sharing.pausedUntil,
    ...sharing.temporaryShares.map((share) => share.until),
  ].flatMap((end) => (end === null ? [] : [new Date(end).getTime()]));
  const next = Math.min(...ends.filter((end) => end > now.getTime()));
  useEffect(() => {
    if (!Number.isFinite(next)) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A timer capped short of the end sets the next itself: `next` is unchanged, so this effect
    // wouldn't run again.
    const wait = () => {
      const left = next - Date.now();
      timer = setTimeout(
        left > MAX_TIMER_MS
          ? wait
          : () => {
              setNow(new Date());
              void queryClient.invalidateQueries({ queryKey: locationSharingQueryKey });
              void queryClient.invalidateQueries({ queryKey: locationRemindersQueryKey });
              void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
            },
        Math.min(left, MAX_TIMER_MS),
      );
    };
    wait();
    return () => {
      clearTimeout(timer);
    };
  }, [next, queryClient]);
  return now;
}

/** The list with the member added, or taken out if it held them. */
function toggle(list: readonly string[], memberId: string): string[] {
  return list.includes(memberId) ? list.filter((id) => id !== memberId) : [...list, memberId];
}

function SharingSettings({
  viewer,
  sharing,
  members,
  canEdit,
}: {
  readonly viewer: Viewer;
  readonly sharing: LocationSharing;
  readonly members: readonly Member[];
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const queryClient = useQueryClient();
  const nameList = useNameList();
  const now = useNow(sharing);
  const change = useChangeLocationSharing();
  const deleteShare = useDeleteTemporaryShare();
  const ownLocation = useOwnLocation();
  const connectionsChoice = useOwnConnectionsChoice().data;
  const [dialog, setDialog] = useState<"pause" | "temporary" | "delete-history" | undefined>();

  // A Child decides only once a Parent let them; for anyone else the server leaves it out.
  const withoutControl = viewer.role === "child" && sharing.decidesOwnLocation !== true;
  // Only members with view or edit on Location may be named: the server refuses the others.
  const withAccess = new Set(sharing.membersWithAccess);
  const others = members.filter(
    (member) => member.id !== viewer.id && member.state !== "removed" && withAccess.has(member.id),
  );
  const byId = new Map(members.map((member) => [member.id, member]));
  const namesOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const member = byId.get(id);
      return member === undefined ? [] : [member.displayName];
    });

  const pausedUntil =
    !sharing.stopped && sharing.pausedUntil !== null && new Date(sharing.pausedUntil) > now
      ? sharing.pausedUntil
      : null;
  const temporaryShares = sharing.temporaryShares.filter(
    (share) => share.until === null || new Date(share.until) > now,
  );
  // Whoever sees the member now, by choice or for a while: told of a pause or a stop.
  const seeingIds = [
    ...new Set([...sharing.shareWith, ...temporaryShares.flatMap((share) => share.memberIds)]),
  ];

  /**
   * The settings now, whole, with the change made: the server takes them only whole. They are read
   * when the change is made rather than at this render, as an Undo comes seconds after its toast.
   */
  function changeSharing(patch: Partial<ChangeLocationSharing>): Promise<LocationSharing> {
    const current = queryClient.getQueryData<LocationSharing>(locationSharingQueryKey) ?? sharing;
    // A Child without control has no pause or stop to keep.
    const currentWithoutControl = viewer.role === "child" && current.decidesOwnLocation !== true;
    return change.mutateAsync({
      shareWith: [...current.shareWith],
      pausedUntil: currentWithoutControl || current.stopped ? null : current.pausedUntil,
      stopped: currentWithoutControl ? false : current.stopped,
      checkInRecipients: [...current.checkInRecipients],
      ...patch,
    });
  }

  function showError(error: unknown) {
    toast.show({ tone: "danger", title: sharingErrorText(error, t) });
  }

  function stop() {
    const before = { pausedUntil };
    const told = namesOf(seeingIds);
    const goesOn = [
      ...((ownLocation?.sendsFor ?? 0) > 0 ? [t("reminders.ownLocation.stillUsed")] : []),
      ...(mayKnowWithoutSharing(connectionsChoice) ? [t("connectionsKnow.stillKnow")] : []),
    ];
    changeSharing({ stopped: true, pausedUntil: null }).then(
      () => showStopped(before, told, goesOn),
      showError,
    );
  }

  /** "You stopped sharing", with an Undo that puts back the sharing as it was before. */
  function showStopped(
    before: { readonly pausedUntil: string | null },
    told: readonly string[],
    goesOn: readonly string[],
  ) {
    const lines = [
      ...(told.length === 0
        ? []
        : [t("sharing.stoppedToastBody", { names: nameList(told), count: told.length })]),
      ...goesOn,
    ];
    const id = toast.show({
      tone: "success",
      title: t("sharing.stoppedToast"),
      ...(lines.length === 0 ? {} : { description: lines.join(" ") }),
      action: (
        <Button
          variant="ghost"
          onClick={() => {
            toast.dismiss(id);
            // Back to how it was: sharing, or paused until the same moment if that is still ahead.
            const pause =
              before.pausedUntil !== null && new Date(before.pausedUntil) > new Date()
                ? before.pausedUntil
                : null;
            changeSharing({ stopped: false, pausedUntil: pause }).catch(showError);
          }}
        >
          {t("sharing.undo")}
        </Button>
      ),
    });
  }

  const busy = change.isPending;
  const candidates = withoutControl ? others.filter((member) => member.role === "child") : others;
  // Those already seeing the member aren't offered a temporary share: a Child's Parents always see them.
  const alreadySeeing = new Set([
    ...seeingIds,
    ...(withoutControl ? others.filter((member) => member.role === "parent").map((m) => m.id) : []),
  ]);

  const left = (
    <>
      <StatusCard
        viewer={viewer}
        sharing={sharing}
        members={others}
        canEdit={canEdit}
        withoutControl={withoutControl}
        pausedUntil={pausedUntil}
        sharesWithAnyone={seeingIds.length > 0}
        ownLocation={ownLocation}
        forConnections={sendsForConnections(connectionsChoice)}
        busy={busy}
        onPause={() => {
          setDialog("pause");
        }}
        onResume={() => {
          changeSharing({ pausedUntil: null }).catch(showError);
        }}
        onStop={stop}
        onShareAgain={() => {
          changeSharing({ stopped: false }).catch(showError);
        }}
      />
      {canEdit && !withoutControl && viewer.role === "child" ? (
        <Alert tone="info">{t("sharing.status.controlInfo")}</Alert>
      ) : null}
      <ConnectionsCard viewerRole={viewer.role} />
      {ownLocation?.maySwitch !== true ? null : (
        <Card title={t("reminders.ownLocation.title")}>
          <OwnLocationSwitch
            ownLocation={ownLocation}
            description={t("reminders.ownLocation.description")}
          />
        </Card>
      )}
      {canEdit ? (
        <Card
          title={
            withoutControl
              ? t("sharing.whoSees.otherChildren")
              : sharing.stopped
                ? t("sharing.whoSees.titleStopped")
                : t("sharing.whoSees.title")
          }
          subtitle={
            withoutControl
              ? t("sharing.whoSees.otherChildrenDescription")
              : sharing.stopped
                ? t("sharing.whoSees.descriptionStopped")
                : t("sharing.whoSees.description")
          }
        >
          {candidates.length === 0 ? (
            <p className="m-0 type-body-sm text-muted-foreground">
              {withoutControl ? t("sharing.whoSees.noOtherChildren") : t("sharing.whoSees.nobody")}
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
                    disabled={busy || (sharing.stopped && !withoutControl)}
                    onChange={() => {
                      changeSharing({ shareWith: toggle(sharing.shareWith, member.id) }).catch(
                        showError,
                      );
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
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
            setDialog("temporary");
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
                    changeSharing({
                      checkInRecipients: toggle(sharing.checkInRecipients, member.id),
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
            setDialog("delete-history");
          }}
        >
          {t("sharing.history.delete")}
        </Button>
      </Card>
    </>
  );

  const close = () => {
    setDialog(undefined);
  };
  return (
    <>
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">{left}</div>
        <div className="flex min-w-0 flex-col gap-4">{right}</div>
      </div>
      {dialog === "pause" ? (
        <PauseDialog
          viewerNames={namesOf(seeingIds)}
          goesOn={<PauseGoesOn ownLocation={ownLocation} viewerRole={viewer.role} />}
          onPause={(until) => changeSharing({ pausedUntil: until.toISOString() })}
          onClose={close}
        />
      ) : null}
      {dialog === "temporary" ? (
        <TemporaryShareDialog
          candidates={others.filter((member) => !alreadySeeing.has(member.id))}
          seeingNames={namesOf([...alreadySeeing])}
          onClose={close}
        />
      ) : null}
      {dialog === "delete-history" ? (
        <DeleteLocationHistoryDialog
          memberId={viewer.id}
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

/** The state icon of the status card, in its tone. */
function StateIcon({ name, tone }: { readonly name: IconName; readonly tone: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-10 flex-none place-items-center rounded-full", tone)}
    >
      <Icon name={name} size={20} />
    </span>
  );
}

/**
 * Whether the member shares now, and with whom, with the way to pause, resume, stop or share
 * again: a Child without control is told that a parent decides, with no buttons.
 */
function StatusCard({
  viewer,
  sharing,
  members,
  canEdit,
  withoutControl,
  pausedUntil,
  sharesWithAnyone,
  ownLocation,
  forConnections,
  busy,
  onPause,
  onResume,
  onStop,
  onShareAgain,
}: {
  readonly viewer: Viewer;
  readonly sharing: LocationSharing;
  readonly members: readonly Member[];
  readonly canEdit: boolean;
  readonly withoutControl: boolean;
  readonly pausedUntil: string | null;
  readonly sharesWithAnyone: boolean;
  readonly ownLocation: OwnLocation | undefined;
  readonly forConnections: SendsForConnections;
  readonly busy: boolean;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
  readonly onShareAgain: () => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const formatUntil = useFormatUntil(useClock());
  const chosen = members
    .filter((member) => sharing.shareWith.includes(member.id))
    .map((member) => member.displayName);
  const names = { names: nameList(chosen), count: chosen.length };

  // Not sharing, the phone may still send for the member's own reminders or for connections: said
  // wherever it is so.
  const sendsFor = ownLocation?.sendsFor ?? 0;
  const stillSends = [
    ...(sendsFor > 0 ? [t("reminders.ownLocation.stillSends", { count: sendsFor })] : []),
    ...(forConnections === "sends" ? [t("connectionsKnow.stillSends")] : []),
  ];

  let icon: IconName;
  let tone: string;
  let title: string;
  let body: string;
  let actions = null;
  if (!canEdit) {
    icon = "eye-off";
    tone = "bg-neutral-subtle text-neutral-foreground";
    title = t("sharing.status.viewOnly");
    body = t("sharing.status.viewOnlyBody");
  } else if (withoutControl) {
    const parents = members
      .filter((member) => member.role === "parent")
      .map((member) => member.displayName);
    icon = "users";
    tone = "bg-brand-subtle text-brand-subtle-foreground";
    title = t("sharing.status.withParents");
    body =
      parents.length === 0
        ? t("sharing.status.withParentsBodyNobody")
        : t("sharing.status.withParentsBody", { names: nameList(parents), count: parents.length });
  } else if (sharing.stopped) {
    icon = "eye-off";
    tone = "bg-neutral-subtle text-neutral-foreground";
    title = t("sharing.status.stopped");
    // "Takes no positions" only when nothing else uses the phone, for certain.
    if (sendsFor > 0 || forConnections !== "sends-nothing") {
      body = [
        ...(chosen.length === 0 ? [] : [t("sharing.stoppedToastBody", names)]),
        ...stillSends,
      ].join(" ");
    } else {
      body =
        chosen.length === 0
          ? t("sharing.status.stoppedBodyNobody")
          : t("sharing.status.stoppedBody", names);
    }
    actions = (
      <Button iconLeft={<Icon name="play" size={14} />} loading={busy} onClick={onShareAgain}>
        {t("sharing.shareAgain")}
      </Button>
    );
  } else if (pausedUntil !== null) {
    const time = formatUntil(pausedUntil);
    icon = "circle-pause";
    tone = "bg-warning-subtle text-warning-foreground";
    title = t("sharing.status.paused", { time });
    body = [
      chosen.length === 0
        ? t("sharing.status.pausedBodyNobody")
        : t("sharing.status.pausedBody", { ...names, time }),
      ...stillSends,
    ].join(" ");
    actions = (
      <>
        <Button iconLeft={<Icon name="play" size={14} />} loading={busy} onClick={onResume}>
          {t("sharing.resume")}
        </Button>
        <Button variant="ghost" className="text-muted-foreground" disabled={busy} onClick={onStop}>
          {t("sharing.stop")}
        </Button>
      </>
    );
  } else {
    icon = "share-2";
    tone = "bg-success-subtle text-success-foreground";
    title =
      chosen.length === 0
        ? t("sharing.status.sharingWithNobody")
        : t("sharing.status.sharingWith", { names: nameList(chosen) });
    const youDecide = viewer.role === "child" ? [t("sharing.status.youDecide")] : [];
    body = (
      !sharesWithAnyone && forConnections === "sends"
        ? [...youDecide, ...stillSends]
        : [
            ...(chosen.length === 0 ? [t("sharing.status.sharingWithNobodyBody")] : []),
            ...youDecide,
            t("sharing.webHelper"),
          ]
    ).join(" ");
    // Pausing or stopping sharing with nobody changes nothing anyone sees.
    actions = sharesWithAnyone ? (
      <>
        <Button
          variant="secondary"
          iconLeft={<Icon name="pause" size={14} />}
          disabled={busy}
          onClick={onPause}
        >
          {t("sharing.pause")}
        </Button>
        <Button variant="ghost" className="text-muted-foreground" disabled={busy} onClick={onStop}>
          {t("sharing.stop")}
        </Button>
      </>
    ) : null;
  }

  return (
    <Card>
      <div className="flex min-w-0 items-start gap-3">
        <StateIcon name={icon} tone={tone} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="m-0 type-body font-semibold text-foreground wrap-anywhere">{title}</h2>
          {body === "" ? null : <p className="m-0 type-body-sm text-muted-foreground">{body}</p>}
          {actions === null ? null : <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
    </Card>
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
