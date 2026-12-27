import {
  problemTypes,
  REMINDER_TEXT_MAX_LENGTH,
  reminderPlaceKinds,
  type ChangeReminder,
  type Member,
  type Place,
  type Reminder,
  type ReminderMoment,
  type ReminderPlace,
  type ReminderPlaceKind,
  type ReminderRepeat,
  type StoredLink,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  FormDialog,
  Icon,
  IconButton,
  Input,
  ItemLink,
  SegmentedControl,
  SelectMenu,
  useToast,
  type IconName,
  type SelectMenuOption,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import {
  useAddLocationReminder,
  useChangeLocationReminder,
  useLocationPlaces,
  useLocationReminders,
  useSetLocationReminderAgain,
  useSetOwnLocationForReminders,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { ModuleLink } from "../../shell/module-link.tsx";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import type { ItemActionDialogProps } from "../../shell/surfaces.ts";
import { useOnline } from "../../shell/use-online.ts";
import { useLocationPeople, type LocationPerson } from "./location-people.ts";
import { isStale } from "./member-location.tsx";
import { newPlacePath } from "./paths.ts";
import { useCanEditLocation } from "./places.ts";
import { useReminderWords } from "./reminder-words.ts";
import { MemberChip, sharingErrorText, type MemberLook } from "./sharing-dialogs.tsx";
import { useClock } from "./use-clock.ts";

/** An item a new reminder starts from, by "Remind me at a place" in the item's menu. */
interface ReminderItem {
  readonly link: StoredLink;
  readonly title: string;
}

/** Someone the form offers: the caller, or a person their map shows. */
interface Candidate {
  readonly id: string;
  readonly look: MemberLook;
}

function isMoment(value: string): value is ReminderMoment {
  return value === "arrive" || value === "leave";
}

function isRepeat(value: string): value is ReminderRepeat {
  return value === "once" || value === "every-time";
}

/** A reminder's place as the menu's value: `any:<icon>` or `place:<id>`. */
function placeValue(place: ReminderPlace | undefined): string {
  if (place === undefined) return "";
  return place.kind === "any" ? `any:${place.icon}` : `place:${place.placeId}`;
}

/** The place behind a value the menu gave. */
function placeOfValue(value: string): ReminderPlace | undefined {
  const [kind, key = ""] = value.split(":");
  if (kind === "place") return { kind: "place", placeId: key };
  const icon = reminderPlaceKinds.find((entry) => entry === key);
  return icon === undefined ? undefined : { kind: "any", icon };
}

/** The words for a reminder the server refused. */
function reminderErrorText(error: unknown, t: TFunction<"location">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.tooManyReminders:
      return t("reminders.errors.tooMany");
    case problemTypes.locationMemberNotAllowed:
      return t("reminders.errors.personNotAllowed");
    case problemTypes.notFound:
      return t("reminders.errors.placeGone");
    default:
      break;
  }
  if (
    error instanceof ApiProblem &&
    error.problem.type === problemTypes.validationFailed &&
    (error.problem.reasons ?? []).includes("link-not-available")
  ) {
    return t("reminders.errors.linkNotAvailable");
  }
  return sharingErrorText(error, t);
}

/** The kinds of place the form offers: those of two places or more, and the one already chosen. */
function offeredKinds(places: readonly Place[], chosen: ReminderPlace | undefined) {
  return reminderPlaceKinds
    .map((icon) => ({ icon, count: places.filter((place) => place.icon === icon).length }))
    .filter(
      ({ icon, count }) => count >= 2 || (chosen?.kind === "any" && chosen.icon === icon),
    ) satisfies { icon: ReminderPlaceKind; count: number }[];
}

/** Whether the person's newest position lies in the place the reminder comes at. */
function isAt(
  person: LocationPerson,
  place: ReminderPlace,
  places: readonly Place[],
): string | undefined {
  const name = person.location.latest?.placeName;
  if (name?.kind !== "place") return undefined;
  const matches =
    place.kind === "place"
      ? place.placeId === name.placeId
      : places.some((entry) => entry.id === name.placeId && entry.icon === place.icon);
  return matches ? name.name : undefined;
}

/** A labelled group of the form's own controls, where a Field's single control doesn't do. */
function Labelled({
  id,
  label,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span id={id} className="type-label text-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

const offerFacts = [
  { key: "nobody", icon: "eye-off" },
  { key: "newest", icon: "map-pin" },
  { key: "needed", icon: "battery-medium" },
  { key: "inSight", icon: "bell" },
] as const satisfies readonly { key: string; icon: IconName }[];

/** What the phone sends for own reminders and who sees it, before the member agrees to it. */
function OfferFacts() {
  const { t } = useTranslation("location");
  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {offerFacts.map(({ key, icon }) => (
          <li key={key} className="flex items-start gap-3">
            <span className="grid size-10 flex-none place-items-center rounded-full bg-info-subtle text-info-foreground">
              <Icon name={icon} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t(`reminders.offer.${key}.title`)}</span>
              <span className="block type-body-sm text-muted-foreground">
                {t(`reminders.offer.${key}.body`)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <Alert tone="info">{t("reminders.offer.then")}</Alert>
    </>
  );
}

/**
 * A reminder's form (docs/location/reminders.md): a new one, one started from another module's
 * item, or one to change, with why it can't work now at its top. Saved while the member's location
 * isn't used for their own reminders, it goes on to offer that. Rendered only while open.
 */
export function ReminderDialog({
  reminder,
  item,
  onDelete,
  onClose,
}: {
  /** The reminder to change; a new one when left out. */
  readonly reminder?: Reminder;
  readonly item?: ReminderItem;
  /** Deletes the reminder open, or clears it. */
  readonly onDelete?: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const online = useOnline();
  const now = useClock();
  const formatRecent = useFormatRecent(now);
  const canEdit = useCanEditLocation();
  const session = useSession();
  const members = useMembers();
  const places = useLocationPlaces();
  const reminders = useLocationReminders();
  const { people, error: peopleError } = useLocationPeople();
  const add = useAddLocationReminder();
  const change = useChangeLocationReminder();
  const setAgain = useSetLocationReminderAgain();
  const setOwnLocation = useSetOwnLocationForReminders();
  const whenId = useId();
  const repeatId = useId();

  const me = session.data?.signedIn === true ? session.data.member : undefined;
  const allPlaces = places.data?.places ?? [];
  const allMembers: readonly Member[] = members.data?.members ?? [];
  const words = useReminderWords({ me: me?.id ?? "", places: allPlaces, members: allMembers });

  const [text, setText] = useState(
    reminder?.text ?? item?.title.trim().slice(0, REMINDER_TEXT_MAX_LENGTH) ?? "",
  );
  // With view there is no reminder about oneself, so the member chooses someone.
  const [memberId, setMemberId] = useState(reminder?.memberId ?? (canEdit ? me?.id : undefined));
  const [when, setWhen] = useState<ReminderMoment>(reminder?.when ?? "arrive");
  const [place, setPlace] = useState(reminder?.place);
  const [repeat, setRepeat] = useState<ReminderRepeat>(reminder?.repeat ?? "once");
  const [linked, setLinked] = useState(item !== undefined || (reminder?.link ?? null) !== null);
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const [offering, setOffering] = useState(false);

  const isYou = memberId !== undefined && memberId === me?.id;
  const came = reminder?.group === "came";
  const mayUseOwnLocation = reminders.data?.ownLocation.blockedBy === null;

  const others = [...(people?.sharing ?? []), ...(people?.notOnMap ?? [])];
  const candidates: Candidate[] = others.map((person) => ({
    id: person.location.memberId,
    look: {
      displayName: person.name,
      colour: person.colour,
      avatarUrl: person.avatarUrl ?? null,
    },
  }));
  // The reminder's own person stays, even once the map no longer shows them.
  const own = allMembers.find((member) => member.id === reminder?.memberId);
  if (own !== undefined && own.id !== me?.id && !candidates.some(({ id }) => id === own.id)) {
    candidates.push({ id: own.id, look: { ...own, displayName: words.nameOf(own.id) } });
  }
  if (me !== undefined && (canEdit || reminder?.memberId === me.id)) {
    candidates.unshift({
      id: me.id,
      look: me,
    });
  }
  // With view and nobody sharing, there is no one to choose: the form says so in their place.
  const nobodyToChoose = people !== undefined && candidates.length === 0;
  const chosenName = candidates.find(({ id }) => id === memberId)?.look.displayName;

  const placeOptions: SelectMenuOption[] = [
    ...offeredKinds(allPlaces, reminder?.place).map(({ icon, count }) => ({
      value: placeValue({ kind: "any", icon }),
      label: t(`reminders.anyPlace.${icon}`),
      description: t("reminders.form.kindPlaces", { count }),
    })),
    ...allPlaces.map((entry) => ({
      value: placeValue({ kind: "place", placeId: entry.id }),
      label: entry.name,
    })),
  ];
  const samePlace = placeValue(place) === placeValue(reminder?.place);
  // A deleted place shows as none, and may stay so while something else is changed.
  const placeMissing =
    place === undefined ||
    (!(reminder !== undefined && samePlace) &&
      places.isSuccess &&
      !placeOptions.some((option) => option.value === placeValue(place)));

  const textMissing = text.trim() === "";
  const personMissing = chosenName === undefined;

  /** "You're at Home now": it comes on the next arrival. Said only while it is known to be so. */
  function alreadyThere() {
    if (when !== "arrive" || place === undefined) return null;
    const person = isYou ? people?.you : others.find((p) => p.location.memberId === memberId);
    const latest = person?.location.latest;
    if (person === undefined || latest === undefined || isStale(latest, now)) return null;
    if (!isYou && person.location.state !== "sharing") return null;
    const at = isAt(person, place, allPlaces);
    if (at === undefined) return null;
    return isYou ? (
      <Alert tone="info" title={t("reminders.form.youAreThere", { place: at })}>
        {t("reminders.form.alreadyThere")}
      </Alert>
    ) : (
      <Alert
        tone="info"
        title={t("notifications.arrived.body", { memberName: person.name, placeName: at })}
      >
        {t("reminders.form.alreadyThereOther", { name: person.name })}
      </Alert>
    );
  }

  function hint(): string {
    if (!canEdit && reminder === undefined && !nobodyToChoose) return t("reminders.form.viewOnly");
    if (!isYou && chosenName !== undefined)
      return t("reminders.form.notTold", { name: chosenName });
    return isYou && place !== undefined ? t("reminders.form.missed") : t("reminders.form.onlyYou");
  }

  /** Only what changed: the server checks each field sent, and a new place counts as setting it. */
  function changesOf(before: Reminder, who: string, where: ReminderPlace): ChangeReminder {
    return {
      ...(text.trim() === before.text ? {} : { text: text.trim() }),
      ...(who === before.memberId ? {} : { memberId: who }),
      ...(when === before.when ? {} : { when }),
      ...(samePlace ? {} : { place: where }),
      ...(repeat === before.repeat ? {} : { repeat }),
      ...(before.link !== null && !linked ? { link: null } : {}),
    };
  }

  /** Saves the form; the answer is the reminder as it is now. */
  async function save(who: string, where: ReminderPlace): Promise<Reminder> {
    if (reminder === undefined) {
      return add.mutateAsync({
        text: text.trim(),
        memberId: who,
        when,
        place: where,
        repeat,
        ...(item !== undefined && linked ? { link: item.link } : {}),
      });
    }
    const changes = changesOf(reminder, who, where);
    const saved =
      Object.keys(changes).length === 0
        ? reminder
        : await change.mutateAsync({ id: reminder.id, change: changes });
    return came ? setAgain.mutateAsync(reminder.id) : saved;
  }

  function finish() {
    onClose();
    if (reminder === undefined || came) {
      toast.show({ tone: "success", title: t("reminders.added") });
    }
  }

  /** Closes the form, or goes on to offer the member's location when the reminder needs it. */
  function showSaved(saved: Reminder) {
    setPending(false);
    // One that already said so offers it at the form's top, so saving it doesn't ask again.
    const offers =
      saved.notWorking?.reason === "own-location-not-used" &&
      reminder?.notWorking?.reason !== "own-location-not-used" &&
      mayUseOwnLocation;
    if (offers) setOffering(true);
    else finish();
  }

  function submit() {
    setChecked(true);
    if (textMissing || personMissing || memberId === undefined || placeMissing) return;
    setPending(true);
    setError(undefined);
    save(memberId, place).then(showSaved, (failure: unknown) => {
      setPending(false);
      setError(failure);
    });
  }

  function switchOwnLocationOn(then: () => void) {
    setError(undefined);
    setOwnLocation.mutateAsync(true).then(then, setError);
  }

  const errorAlert =
    error === undefined ? null : <Alert tone="danger">{reminderErrorText(error, t)}</Alert>;

  if (offering) {
    return (
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!open) finish();
        }}
        title={t("reminders.offer.title")}
        description={t("reminders.offer.description")}
        primary={{
          label: t("reminders.offer.use"),
          loading: setOwnLocation.isPending,
          disabled: !online,
        }}
        cancelLabel={t("reminders.offer.notNow")}
        closeLabel={t("reminders.form.close")}
        error={errorAlert}
        onSubmit={() => {
          switchOwnLocationOn(finish);
        }}
      >
        <OfferFacts />
      </FormDialog>
    );
  }

  const notWorking = reminder === undefined ? undefined : words.notWorking(reminder);
  const noPlaces = places.data?.places.length === 0;

  function linkPart() {
    if (!linked) return null;
    const saved = reminder?.link ?? null;
    return (
      <div role="group" aria-label={t("reminders.form.link")} className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          {saved !== null ? (
            <ModuleLink link={saved} />
          ) : item === undefined ? null : (
            <ItemLink
              state="available"
              title={item.title}
              moduleName={t(`${item.link.module}:name`, { defaultValue: item.link.module })}
              labels={{ untitled: t("links.untitled", { ns: "common" }) }}
              // The member is on the item already, so its chip leads nowhere.
              href=""
              renderLink={({ children, className }) => (
                <span className={className}>{children}</span>
              )}
            />
          )}
        </span>
        <IconButton
          icon={<Icon name="x" size={16} />}
          label={t("reminders.form.removeLink")}
          onClick={() => {
            setLinked(false);
          }}
        />
      </div>
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(reminder === undefined ? "reminders.form.newTitle" : "reminders.form.title")}
      primary={{
        label: t(
          reminder === undefined
            ? "reminders.form.set"
            : came
              ? "reminders.form.setAgain"
              : "reminders.form.save",
        ),
        loading: pending,
        disabled: !online,
      }}
      cancelLabel={t("reminders.form.cancel")}
      closeLabel={t("reminders.form.close")}
      destructive={
        onDelete === undefined ? undefined : (
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={14} />}
            disabled={!online || pending}
            onClick={onDelete}
          >
            {t("reminders.form.delete")}
          </Button>
        )
      }
      error={errorAlert}
      onSubmit={submit}
    >
      {online ? null : (
        <Alert tone="info" live>
          {t("reminders.offline.form")}
        </Alert>
      )}
      {notWorking === undefined ? null : (
        <Alert
          tone="warning"
          title={notWorking.title}
          action={
            reminder?.notWorking?.reason === "own-location-not-used" && mayUseOwnLocation ? (
              <Button
                variant="secondary"
                loading={setOwnLocation.isPending}
                disabled={!online}
                onClick={() => {
                  // The reminder read again then says what is still missing, if anything.
                  switchOwnLocationOn(() => undefined);
                }}
              >
                {t("reminders.offer.use")}
              </Button>
            ) : undefined
          }
        >
          {notWorking.body}
        </Alert>
      )}
      {came && reminder.lastCameAt !== null ? (
        <Alert
          tone="info"
          title={t("reminders.came.title", { when: formatRecent(reminder.lastCameAt) })}
        >
          {t("reminders.came.body")}
        </Alert>
      ) : null}
      <Input
        label={t("reminders.form.text")}
        placeholder={t("reminders.form.textPlaceholder")}
        value={text}
        maxLength={REMINDER_TEXT_MAX_LENGTH}
        autoComplete="off"
        onChange={(event) => {
          setText(event.target.value);
        }}
        error={checked && textMissing ? t("reminders.form.textRequired") : undefined}
      />
      {linkPart()}
      <Labelled id={whenId} label={t("reminders.form.remindWhen")}>
        {nobodyToChoose ? (
          <Alert tone="info" title={t("reminders.nobody.title")}>
            {t("reminders.nobody.body")}
          </Alert>
        ) : null}
        <div role="group" aria-labelledby={whenId} className="flex flex-wrap gap-2">
          {candidates.map(({ id, look }) => (
            <MemberChip
              key={id}
              member={look}
              {...(id === me?.id ? { label: t("reminders.form.you") } : {})}
              selected={id === memberId}
              onToggle={() => {
                setMemberId(id);
              }}
            />
          ))}
        </div>
        {people === undefined && peopleError !== null ? (
          <p role="alert" className="m-0 type-body-sm text-destructive-text">
            {t("reminders.form.peopleFailed")}
          </p>
        ) : checked && personMissing ? (
          <p role="alert" className="m-0 type-body-sm text-destructive-text">
            {t("reminders.form.personRequired")}
          </p>
        ) : null}
        <SegmentedControl
          aria-labelledby={whenId}
          className="w-full"
          value={when}
          onChange={(value) => {
            if (isMoment(value)) setWhen(value);
          }}
          options={
            isYou
              ? [
                  { value: "arrive", label: t("reminders.form.youArrive") },
                  { value: "leave", label: t("reminders.form.youLeave") },
                ]
              : chosenName === undefined
                ? [
                    { value: "arrive", label: t("reminders.form.someoneArrives") },
                    { value: "leave", label: t("reminders.form.someoneLeaves") },
                  ]
                : [
                    {
                      value: "arrive",
                      label: t("reminders.form.otherArrives", { name: chosenName }),
                    },
                    {
                      value: "leave",
                      label: t("reminders.form.otherLeaves", { name: chosenName }),
                    },
                  ]
          }
        />
      </Labelled>
      <div className="flex min-w-0 flex-col gap-2">
        {noPlaces && placeOptions.length === 0 ? (
          <Alert tone="info" title={t("reminders.noPlaces.title")}>
            {t("reminders.noPlaces.body")}
          </Alert>
        ) : (
          <SelectMenu
            label={t("reminders.form.where")}
            placeholder={t("reminders.form.wherePlaceholder")}
            options={placeOptions}
            value={placeValue(place)}
            onChange={(value) => {
              setPlace(placeOfValue(value));
            }}
            {...(places.isError
              ? { error: t("places.loadFailed") }
              : checked && placeMissing
                ? { error: t("reminders.form.whereRequired") }
                : {})}
          />
        )}
        {canEdit ? (
          <RouterButtonLink
            to={newPlacePath}
            className="self-start"
            variant="secondary"
            iconLeft={<Icon name="plus" size={16} />}
          >
            {t("reminders.noPlaces.add")}
          </RouterButtonLink>
        ) : null}
      </div>
      {alreadyThere()}
      <Labelled id={repeatId} label={t("reminders.form.howOften")}>
        <SegmentedControl
          aria-labelledby={repeatId}
          className="w-full"
          value={repeat}
          onChange={(value) => {
            if (isRepeat(value)) setRepeat(value);
          }}
          options={[
            { value: "once", label: t("reminders.repeats.once") },
            { value: "every-time", label: t("reminders.repeats.every-time") },
          ]}
        />
        <p className="m-0 type-body-sm text-muted-foreground">{hint()}</p>
      </Labelled>
    </FormDialog>
  );
}

/** "Remind me at a place" on another module's item: a new reminder with its title and its link. */
export function ReminderItemActionDialog({ link, title, onClose }: ItemActionDialogProps) {
  return <ReminderDialog item={{ link, title }} onClose={onClose} />;
}
