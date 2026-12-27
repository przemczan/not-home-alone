import { problemTypes, type Member } from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  FormDialog,
  Icon,
  Input,
  RadioGroup,
  SegmentedControl,
  Tag,
} from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useCreateTemporaryShare } from "../../api/location.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import {
  defaultTimeOfDay,
  HOUR_MS,
  nextTimeOfDay,
  TIME_OF_DAY_PATTERN,
  useFormatUntil,
  useNameList,
} from "./sharing-time.ts";

/** The words for a failed change of the member's sharing. */
export function sharingErrorText(error: unknown, t: TFunction<"location">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.sharedDevice:
      return t("sharing.errors.sharedDevice");
    case problemTypes.locationMemberNotAllowed:
      return t("sharing.errors.memberNotAllowed");
    case problemTypes.childWithoutControl:
      return t("sharing.errors.childWithoutControl");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** What a member's avatar and name need of them. */
export type MemberLook = Pick<Member, "displayName" | "colour" | "avatarUrl">;

/** A member's avatar beside their name, which already names them. */
export function MemberAvatar({
  member,
  size,
}: {
  readonly member: MemberLook;
  readonly size: "xs" | "md";
}) {
  return (
    <span aria-hidden="true" className="grid flex-none">
      <Avatar
        name={member.displayName}
        color={member.colour}
        size={size}
        {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
      />
    </span>
  );
}

/** A member as a chip to pick: avatar and name, a check once picked. */
export function MemberChip({
  member,
  label = member.displayName,
  selected,
  disabled = false,
  onToggle,
}: {
  readonly member: MemberLook;
  /** What the chip says instead of the member's name, such as "You". */
  readonly label?: string;
  readonly selected: boolean;
  readonly disabled?: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <Tag
      selected={selected}
      icon={<MemberAvatar member={member} size="xs" />}
      // Tag has no disabled state; a chip that can't change now ignores the press.
      onClick={disabled ? () => undefined : onToggle}
    >
      {label}
      {selected ? <Icon name="check" size={14} /> : null}
    </Tag>
  );
}

type PauseLength = "hour" | "time";

function isPauseLength(value: string): value is PauseLength {
  return value === "hour" || value === "time";
}

/**
 * Pauses the member's sharing for an hour or until a time they set; it starts again by itself
 * then. Rendered only while open.
 */
export function PauseDialog({
  viewerNames,
  ownLocation,
  onPause,
  onClose,
}: {
  /** Who sees the member now, told they will see "Paused until …". */
  readonly viewerNames: readonly string[];
  /** What pausing leaves as it is: the member's location for their own reminders; null for none. */
  readonly ownLocation: ReactNode;
  /** Pauses until the moment; the dialog closes once it resolves and shows a rejection. */
  readonly onPause: (until: Date) => Promise<unknown>;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  // The moment the dialog opened, which its labels count from.
  const [now] = useState(() => new Date());
  const formatUntil = useFormatUntil(now);
  const [length, setLength] = useState<PauseLength>("hour");
  const [time, setTime] = useState(() => defaultTimeOfDay(now));
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  const timeValid = TIME_OF_DAY_PATTERN.test(time);
  const untilFrom = (from: Date): Date | undefined =>
    length === "hour"
      ? new Date(from.getTime() + HOUR_MS)
      : timeValid
        ? nextTimeOfDay(time, from)
        : undefined;
  const until = untilFrom(now);

  function submit() {
    setChecked(true);
    // Counted from now, not from when the dialog opened: a time that passed meanwhile is tomorrow's.
    const pauseUntil = untilFrom(new Date());
    if (pauseUntil === undefined) return;
    setPending(true);
    setError(undefined);
    onPause(pauseUntil).then(onClose, (failure: unknown) => {
      setPending(false);
      setError(failure);
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sharing.pauseDialog.title")}
      description={
        viewerNames.length === 0
          ? t("sharing.pauseDialog.descriptionNobody")
          : t("sharing.pauseDialog.description", {
              names: nameList(viewerNames),
              count: viewerNames.length,
            })
      }
      primary={{
        label:
          until === undefined
            ? t("sharing.pause")
            : t("sharing.pauseDialog.confirm", { time: formatUntil(until) }),
        loading: pending,
      }}
      cancelLabel={t("sharing.pauseDialog.cancel")}
      closeLabel={t("sharing.pauseDialog.close")}
      error={error === undefined ? null : <Alert tone="danger">{sharingErrorText(error, t)}</Alert>}
      onSubmit={submit}
    >
      <RadioGroup
        variant="card"
        label={t("sharing.pauseDialog.length")}
        value={length}
        onChange={(picked) => {
          if (isPauseLength(picked)) setLength(picked);
        }}
        options={[
          {
            value: "hour",
            label: t("sharing.pauseDialog.hour"),
            description: t("sharing.pauseDialog.hourUntil", {
              time: formatUntil(new Date(now.getTime() + HOUR_MS)),
            }),
          },
          { value: "time", label: t("sharing.pauseDialog.untilTime") },
        ]}
      />
      {length === "time" ? (
        <Input
          type="time"
          label={t("sharing.pauseDialog.time")}
          value={time}
          className="w-field-xs"
          iconLeft={<Icon name="clock" size={16} />}
          onChange={(event) => {
            setTime(event.target.value);
          }}
          error={checked && !timeValid ? t("sharing.pauseDialog.invalidTime") : undefined}
        />
      ) : null}
      {ownLocation}
    </FormDialog>
  );
}

type ShareLength = "hour" | "time" | "stop";

function isShareLength(value: string): value is ShareLength {
  return value === "hour" || value === "time" || value === "stop";
}

/**
 * "Share my location for a while": the members picked, among those not seeing the member yet,
 * see them until an hour passes, until a time, or until they end it. Rendered only while open.
 */
export function TemporaryShareDialog({
  candidates,
  seeingNames,
  onClose,
}: {
  /** The members who may be picked: those not seeing the member already. */
  readonly candidates: readonly Member[];
  /** Who sees the member already, so isn't offered. */
  readonly seeingNames: readonly string[];
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const create = useCreateTemporaryShare();
  // The moment the dialog opened, which its labels count from.
  const [now] = useState(() => new Date());
  const withId = useId();
  const forId = useId();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [length, setLength] = useState<ShareLength>("hour");
  const [time, setTime] = useState(() => defaultTimeOfDay(now));
  const [checked, setChecked] = useState(false);

  const pickedMembers = candidates.filter((member) => picked.includes(member.id));
  const timeValid = TIME_OF_DAY_PATTERN.test(time);

  function toggle(memberId: string) {
    setPicked((current) =>
      current.includes(memberId) ? current.filter((id) => id !== memberId) : [...current, memberId],
    );
  }

  function submit() {
    setChecked(true);
    if (pickedMembers.length === 0) return;
    // Counted from now, not from when the dialog opened: a time that passed meanwhile is tomorrow's.
    const submitted = new Date();
    let until: string | null;
    if (length === "hour") until = new Date(submitted.getTime() + HOUR_MS).toISOString();
    else if (length === "stop") until = null;
    else if (timeValid) until = nextTimeOfDay(time, submitted).toISOString();
    else return;
    // mutateAsync: the sharing refetched on success may not unmount this, but a closed dialog would.
    create.mutateAsync({ memberIds: pickedMembers.map((member) => member.id), until }).then(
      onClose,
      // The dialog shows the failure.
      () => undefined,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sharing.temporaryDialog.title")}
      description={t("sharing.temporaryDialog.description")}
      primary={{
        label:
          pickedMembers.length === 0
            ? t("sharing.temporaryDialog.confirmNobody")
            : t("sharing.temporaryDialog.confirm", {
                names: nameList(pickedMembers.map((member) => member.displayName)),
              }),
        loading: create.isPending,
        disabled: candidates.length === 0,
      }}
      cancelLabel={t("sharing.temporaryDialog.cancel")}
      closeLabel={t("sharing.temporaryDialog.close")}
      error={
        create.isError ? <Alert tone="danger">{sharingErrorText(create.error, t)}</Alert> : null
      }
      onSubmit={submit}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <span id={withId} className="type-label text-foreground">
          {t("sharing.temporaryDialog.with")}
        </span>
        {candidates.length === 0 ? null : (
          <div role="group" aria-labelledby={withId} className="flex flex-wrap gap-2">
            {candidates.map((member) => (
              <MemberChip
                key={member.id}
                member={member}
                selected={picked.includes(member.id)}
                onToggle={() => {
                  toggle(member.id);
                }}
              />
            ))}
          </div>
        )}
        {checked && candidates.length > 0 && pickedMembers.length === 0 ? (
          <p role="alert" className="m-0 type-body-sm text-destructive-text">
            {t("sharing.temporaryDialog.pickSomeone")}
          </p>
        ) : null}
        {candidates.length === 0 ? (
          <p className="m-0 type-body-sm text-muted-foreground">
            {t("sharing.temporaryDialog.everyoneSees")}
          </p>
        ) : seeingNames.length > 0 ? (
          <p className="m-0 type-body-sm text-muted-foreground">
            {t("sharing.temporaryDialog.alreadySee", {
              names: nameList(seeingNames),
              count: seeingNames.length,
            })}
          </p>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <span id={forId} className="type-label text-foreground">
          {t("sharing.temporaryDialog.for")}
        </span>
        <SegmentedControl
          aria-labelledby={forId}
          className="w-full"
          options={[
            { value: "hour", label: t("sharing.temporaryDialog.hour") },
            { value: "time", label: t("sharing.temporaryDialog.untilTime") },
            { value: "stop", label: t("sharing.temporaryDialog.untilStopped") },
          ]}
          value={length}
          onChange={(value) => {
            if (isShareLength(value)) setLength(value);
          }}
        />
      </div>
      {length === "time" ? (
        <Input
          type="time"
          label={t("sharing.temporaryDialog.until")}
          value={time}
          className="w-field-xs"
          iconLeft={<Icon name="clock" size={16} />}
          onChange={(event) => {
            setTime(event.target.value);
          }}
          error={checked && !timeValid ? t("sharing.pauseDialog.invalidTime") : undefined}
        />
      ) : null}
    </FormDialog>
  );
}
