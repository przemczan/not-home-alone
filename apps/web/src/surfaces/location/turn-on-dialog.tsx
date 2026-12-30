import { problemTypes, type CreateTemporaryShare } from "@nothomealone/contracts";
import { Alert, Button, FormDialog, Icon, RadioGroup } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeLocationSwitch,
  useCreateTemporaryShare,
  useDeleteTemporaryShare,
  useOwnConnectionsChoice,
} from "../../api/location.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { useIntegrationsWords } from "./integrations-words.ts";
import { usesKey, type OwnLocation } from "./location-switch.ts";
import { MemberChip, sharingErrorText, toggled } from "./sharing-dialogs.tsx";
import { useFormatUntil, useNameList } from "./sharing-time.ts";

/** What the member turns their location on from. */
export type TurnOnFor =
  | { readonly kind: "switch" }
  | { readonly kind: "person"; readonly memberId: string }
  | { readonly kind: "integrations" }
  /** A reminder about themselves, already saved. */
  | { readonly kind: "reminder"; readonly text: string }
  /** A "Share for a while" to start with it. */
  | { readonly kind: "share"; readonly share: CreateTemporaryShare };

/** Exactly who sees the member once it is on. */
interface WhoWillSee {
  readonly memberIds: readonly string[];
  /** The running "Share for a while" that go on; the others end. */
  readonly temporaryShareIds: readonly string[];
  /** Whether the "Share for a while" asked for starts. */
  readonly startsShare: boolean;
}

type ChoiceKey = "earlier" | "only" | "nobody";

const NOBODY: WhoWillSee = { memberIds: [], temporaryShareIds: [], startsShare: false };

function someoneWillSee({ memberIds, temporaryShareIds, startsShare }: WhoWillSee): boolean {
  return memberIds.length > 0 || temporaryShareIds.length > 0 || startsShare;
}

/**
 * The ways offered, the one picked first at the top except "Nobody", which stays last
 * (docs/location/decisions/0012-one-location-switch.md#turning-on).
 */
function choicesOf(
  { state, chosen, temporaryShares }: OwnLocation,
  turnOnFor: TurnOnFor,
): { readonly picked: ChoiceKey; readonly choices: ReadonlyMap<ChoiceKey, WhoWillSee> } {
  const startsShare = turnOnFor.kind === "share";
  const newMemberIds = turnOnFor.kind === "person" ? [turnOnFor.memberId] : [];
  const only: WhoWillSee = { memberIds: newMemberIds, temporaryShareIds: [], startsShare };
  const earlier: WhoWillSee = {
    memberIds: [...new Set([...newMemberIds, ...chosen.map((member) => member.id)])],
    temporaryShareIds: temporaryShares.map((share) => share.id),
    startsShare,
  };
  const hasEarlier = chosen.length > 0 || temporaryShares.length > 0;
  const hasNew = startsShare || newMemberIds.length > 0;

  let picked: ChoiceKey = "nobody";
  if (startsShare) picked = hasEarlier && state === "paused" ? "earlier" : "only";
  else if (hasNew) picked = hasEarlier ? "earlier" : "only";
  else if (hasEarlier && (turnOnFor.kind === "switch" || state === "paused")) picked = "earlier";

  const entries: [ChoiceKey, WhoWillSee][] = [
    ...(hasEarlier ? [["earlier", earlier] satisfies [ChoiceKey, WhoWillSee]] : []),
    ...(hasNew ? [["only", only] satisfies [ChoiceKey, WhoWillSee]] : []),
  ];
  if (picked === "only") entries.reverse();
  return { picked, choices: new Map([...entries, ["nobody", NOBODY]]) };
}

/**
 * The one question before location turns on, from wherever: who will see the member, by name, or
 * nobody. "Not now" saves nothing. Rendered only while open.
 */
export function TurnOnDialog({
  ownLocation,
  turnOnFor,
  onClose,
}: {
  readonly ownLocation: OwnLocation;
  readonly turnOnFor: TurnOnFor;
  /** Closes it, with whether location was turned on. */
  readonly onClose: (turnedOn: boolean) => void;
}) {
  const { t } = useTranslation("location");
  const online = useOnline();
  const nameList = useNameList();
  const integrationsWords = useIntegrationsWords();
  const choice = useOwnConnectionsChoice().data;
  const changeSwitch = useChangeLocationSwitch();
  const createShare = useCreateTemporaryShare();
  const deleteShare = useDeleteTemporaryShare();
  // What was asked: settings read again meanwhile don't change the names while they are read.
  const [asked] = useState(ownLocation);
  const [{ picked: pickedFirst, choices }] = useState(() => choicesOf(ownLocation, turnOnFor));
  const formatUntil = useFormatUntil(asked.now);
  const [picked, setPicked] = useState(pickedFirst);
  /** Set once the member chooses people one by one. */
  const [own, setOwn] = useState<WhoWillSee | undefined>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const peopleId = useId();

  const { namesOf, temporaryShares, usesWhen, pausedUntil } = asked;
  const newShare = turnOnFor.kind === "share" ? turnOnFor.share : undefined;
  const newIds = turnOnFor.kind === "person" ? [turnOnFor.memberId] : (newShare?.memberIds ?? []);
  const newNames = { names: nameList(namesOf(newIds)), count: newIds.length };
  const willSee = own ?? choices.get(picked) ?? NOBODY;

  /** "Ola until 12:00" */
  function untilText({ memberIds, until }: Pick<CreateTemporaryShare, "memberIds" | "until">) {
    const names = nameList(namesOf(memberIds));
    return until === null
      ? t("locationSwitch.turnOn.untilStopped", { names })
      : t("locationSwitch.turnOn.until", { names, time: formatUntil(until) });
  }

  function titleText(key: ChoiceKey): string {
    if (key === "nobody") return t("locationSwitch.turnOn.nobody");
    if (key === "earlier") {
      return nameList(namesOf([...new Set([...newIds, ...asked.seeingIds])]));
    }
    if (newShare === undefined) return t("locationSwitch.turnOn.only", newNames);
    return newShare.until === null
      ? t("locationSwitch.turnOn.onlyUntilStopped", newNames)
      : t("locationSwitch.turnOn.onlyUntil", { ...newNames, time: formatUntil(newShare.until) });
  }

  function detailText(key: ChoiceKey): string | undefined {
    if (key === "only") return undefined;
    if (key === "nobody") {
      const ends = nameList(
        namesOf([...new Set(temporaryShares.flatMap((share) => share.memberIds))]),
      );
      const lines = [
        ...(newIds.length > 0 ? [t("locationSwitch.turnOn.nobodyNotAdded", newNames)] : []),
        ...(ends === "" ? [] : [t("locationSwitch.turnOn.nobodyEndsShares", { names: ends })]),
      ];
      return lines.length === 0 ? nobodyText() : lines.join(". ");
    }
    const forAWhile = [
      ...(turnOnFor.kind === "person" ? [t("locationSwitch.turnOn.now", newNames)] : []),
      ...(newShare === undefined ? [] : [untilText(newShare)]),
      ...temporaryShares.map(untilText),
    ];
    if (forAWhile.length === 0) return t("locationSwitch.turnOn.chosenBefore");
    return [
      ...forAWhile,
      ...(asked.chosen.length > 0 ? [t("locationSwitch.turnOn.othersBefore")] : []),
    ].join(". ");
  }

  /** What works with nobody: an older yes to integrations doesn't, unless this turns it into a new one. */
  function nobodyText(): string {
    const integrationsStop =
      turnOnFor.kind !== "integrations" &&
      usesWhen(true).integrations &&
      !usesWhen(false).integrations;
    return integrationsStop
      ? t("locationSwitch.turnOn.nobodyOlderYes")
      : t("locationSwitch.turnOn.nobodyBody");
  }

  function title(): string {
    if (turnOnFor.kind === "integrations") return t("locationSwitch.turnOn.titleIntegrations");
    if (turnOnFor.kind === "share") return t("locationSwitch.turnOn.titleShare");
    return t("locationSwitch.turnOn.title");
  }

  function why(): string {
    if (turnOnFor.kind === "reminder") {
      return pausedUntil === null
        ? t("locationSwitch.turnOn.reminder", { text: turnOnFor.text })
        : t("locationSwitch.turnOn.reminderPaused", { text: turnOnFor.text });
    }
    if (turnOnFor.kind === "integrations") {
      return choice === undefined
        ? ""
        : `${integrationsWords.learn(choice)} ${integrationsWords.who(choice)}`;
    }
    if (turnOnFor.kind === "person" || (turnOnFor.kind === "share" && pausedUntil === null)) {
      return t("locationSwitch.turnOn.person", newNames);
    }
    const paused =
      pausedUntil === null
        ? []
        : [t("locationSwitch.turnOn.paused", { time: formatUntil(pausedUntil) })];
    if (turnOnFor.kind === "share") {
      return [...paused, t("locationSwitch.turnOn.endsPause")].join(" ");
    }
    const uses = usesWhen(someoneWillSee(willSee));
    const key = usesKey(uses);
    return [
      ...paused,
      ...(key === undefined
        ? []
        : [t(`locationSwitch.turnOn.startAgain.${key}`, { count: uses.reminders })]),
    ].join(" ");
  }

  async function turnOn() {
    // The share comes first, and goes again if location doesn't turn on: the other way round, the
    // switch would already have ended shares that can't be brought back.
    const started =
      willSee.startsShare && newShare !== undefined
        ? await createShare.mutateAsync(newShare)
        : undefined;
    try {
      await changeSwitch.mutateAsync({
        to: "on",
        shareWith: [...willSee.memberIds],
        temporaryShareIds: [
          ...willSee.temporaryShareIds,
          ...(started === undefined ? [] : [started.id]),
        ],
        ...(turnOnFor.kind === "integrations" ? { mayKnow: true } : {}),
      });
    } catch (failure) {
      // Why the switch failed is what the member needs to know, not a failed clean-up after it.
      if (started !== undefined) {
        await deleteShare.mutateAsync(started.id).catch(() => undefined);
      }
      throw failure;
    }
  }

  async function submit() {
    setPending(true);
    setError(undefined);
    try {
      await turnOn();
    } catch (failure) {
      setPending(false);
      setError(failure);
      return;
    }
    onClose(true);
  }

  /** Each member, then each "Share for a while" as one chip, as it goes on or ends whole. */
  function people(chosenPeople: WhoWillSee) {
    const shares = [
      ...(newShare === undefined
        ? []
        : [
            {
              id: "new",
              share: newShare,
              selected: chosenPeople.startsShare,
              onToggle: () => {
                setOwn({ ...chosenPeople, startsShare: !chosenPeople.startsShare });
              },
            },
          ]),
      ...temporaryShares.map((share) => ({
        id: share.id,
        share,
        selected: chosenPeople.temporaryShareIds.includes(share.id),
        onToggle: () => {
          setOwn({
            ...chosenPeople,
            temporaryShareIds: toggled(chosenPeople.temporaryShareIds, share.id),
          });
        },
      })),
    ];
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <span id={peopleId} className="type-label text-foreground">
          {t("locationSwitch.turnOn.whoWillSee")}
        </span>
        <div role="group" aria-labelledby={peopleId} className="flex flex-wrap gap-2">
          {asked.others.map((member) => (
            <MemberChip
              key={member.id}
              member={member}
              selected={chosenPeople.memberIds.includes(member.id)}
              onToggle={() => {
                setOwn({
                  ...chosenPeople,
                  memberIds: toggled(chosenPeople.memberIds, member.id),
                });
              }}
            />
          ))}
          {shares.map(({ id, share, selected, onToggle }) => {
            const first = asked.others.find((member) => share.memberIds.includes(member.id));
            return first === undefined ? null : (
              <MemberChip
                key={id}
                member={first}
                label={untilText(share)}
                selected={selected}
                onToggle={onToggle}
              />
            );
          })}
        </div>
        {someoneWillSee(chosenPeople) ? null : (
          <p className="m-0 type-body-sm text-muted-foreground">{t("yourLocation.nobodySees")}</p>
        )}
      </div>
    );
  }

  const description = why();
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose(false);
      }}
      title={title()}
      description={description === "" ? undefined : description}
      primary={{
        label: t("locationSwitch.turnOn.confirm"),
        loading: pending,
        disabled: !online,
      }}
      cancelLabel={t("locationSwitch.turnOn.notNow")}
      closeLabel={t("locationSwitch.turnOn.close")}
      error={
        error === undefined ? null : (
          <Alert tone="danger">
            {problemTypeOf(error) === problemTypes.sharedDevice
              ? t("locationSwitch.sharedDevice")
              : sharingErrorText(error, t)}
          </Alert>
        )
      }
      onSubmit={() => void submit()}
    >
      {online ? null : <Alert live>{t("connectionsKnow.offline")}</Alert>}
      {own === undefined ? (
        <>
          <RadioGroup
            variant="card"
            label={t("locationSwitch.turnOn.whoWillSee")}
            value={picked}
            onChange={(value) => {
              const key = [...choices.keys()].find((each) => each === value);
              if (key !== undefined) setPicked(key);
            }}
            options={[...choices.keys()].map((key) => ({
              value: key,
              label: titleText(key),
              description: detailText(key),
            }))}
          />
          {asked.others.length === 0 ? null : (
            <Button
              variant="secondary"
              className="self-start"
              iconLeft={<Icon name="users" size={16} />}
              onClick={() => {
                setOwn(willSee);
              }}
            >
              {t("locationSwitch.turnOn.choosePeople")}
            </Button>
          )}
        </>
      ) : (
        people(own)
      )}
      <Alert live={false}>{t("locationSwitch.turnOn.openPhone")}</Alert>
    </FormDialog>
  );
}
