import {
  EARLIEST_BIRTH_YEAR,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_PLACE_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
  eventCategories,
  problemTypes,
  type CalendarEvent,
  type CalendarEventChanges,
  type CreateCalendarEvent,
  type EventCategory,
  type EventScope,
  type ResolvedLink,
  type StoredLink,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Checkbox,
  Field,
  FieldGroup,
  FieldRow,
  FormDialog,
  Input,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
} from "@nothomealone/design-system";
import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useCalendarParticipants,
  useChangeCalendarEvent,
  useCreateCalendarEvent,
} from "../../api/calendar.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { ModuleLink } from "../../shell/module-link.tsx";
import { usePlacePicker } from "../../shell/place-picker/use-place-picker.ts";
import {
  noRepeat,
  repeatDraftOf,
  repeatOf,
  sameRepeat,
  withFirstDate,
  withUnit,
  type RepeatDraft,
} from "../../shell/repeat/repeat-draft.ts";
import { RepeatFields } from "../../shell/repeat/repeat-fields.tsx";
import { timeZoneOptions } from "../../shell/time-zones.ts";
import { eventErrorText } from "./event-parts.tsx";
import { ScopeDialog } from "./scope-dialog.tsx";
import { wallClockAt, wallClockIn, wallMinutes, type WallClock } from "./time.ts";

/** How the place is given: written as text, or picked as a link to another module's item. */
type PlaceKind = "text" | "link";

interface Draft {
  readonly title: string;
  readonly description: string;
  /** The place as written; kept while a place is picked, for when the member writes it again. */
  readonly place: string;
  readonly placeKind: PlaceKind;
  /** The place picked, as a link; null for none. */
  readonly placeLink: StoredLink | null;
  /**
   * Whether the event's own place link stays as it is: until the member picks another or clears
   * it, so one they can't open now, whose item they don't know, is never sent.
   */
  readonly keepsEventLink: boolean;
  readonly category: EventCategory;
  readonly allDay: boolean;
  /** `YYYY-MM-DD`. */
  readonly startDate: string;
  /** `HH:mm`; kept while all day, for when the member switches it off again. */
  readonly startTime: string;
  /** `YYYY-MM-DD`; an all-day event's last day. */
  readonly endDate: string;
  readonly endTime: string;
  /** A timed event's zone; the family's by default. */
  readonly timeZone: string;
  readonly participants: readonly string[];
  readonly private: boolean;
  readonly repeat: RepeatDraft;
  /** A Birthday's year of birth as typed, or "" for none. */
  readonly birthYear: string;
  /**
   * The last whole start, which the end and the repeat moved with: a browser empties a date or a
   * time while it is typed again, and the event keeps its length and its repeat its day across.
   */
  readonly anchor: WallClock;
}

/** How long a new event lasts at first, in minutes. */
const NEW_EVENT_MINUTES = 60;

/**
 * Where a new event starts when it was picked on the calendar, on the family's wall clock: a day
 * for an all-day event, whose time is left as the form's own, or a time.
 */
export interface NewEventStart {
  readonly allDay: boolean;
  readonly start: WallClock;
}

/** The next whole hour in the family's zone. */
function nextHour(familyZone: string): WallClock {
  const now = wallMinutes(wallClockIn(new Date(), familyZone));
  return wallClockAt(Math.floor(now / 60) * 60 + 60);
}

/**
 * A new Birthday takes its whole day and comes back every year, with no end, until the member
 * changes that.
 */
function asBirthday(draft: Draft): Draft {
  return {
    ...draft,
    category: "birthday",
    allDay: true,
    endDate: draft.startDate,
    repeat: withUnit(noRepeat, "year", draft.startDate),
  };
}

/**
 * A new event starts where it was picked, or at the next whole hour in the family's zone, for an
 * hour, with nobody taking part, as the server's default; in a category the address names, a
 * Birthday with a birthday's presets.
 */
function newDraft(
  familyZone: string,
  picked: NewEventStart | undefined,
  category: EventCategory | undefined,
  title: string,
): Draft {
  const hour = nextHour(familyZone);
  const start =
    picked === undefined
      ? hour
      : { date: picked.start.date, time: picked.allDay ? hour.time : picked.start.time };
  const end = wallClockAt(wallMinutes(start) + NEW_EVENT_MINUTES);
  const draft: Draft = {
    title,
    description: "",
    place: "",
    placeKind: "text",
    placeLink: null,
    keepsEventLink: false,
    category: "event",
    allDay: picked?.allDay ?? false,
    startDate: start.date,
    startTime: start.time,
    // An all-day event picked on a day takes that day alone.
    endDate: picked?.allDay === true ? start.date : end.date,
    endTime: end.time,
    timeZone: familyZone,
    participants: [],
    private: false,
    repeat: repeatDraftOf(null),
    birthYear: "",
    anchor: start,
  };
  if (category === "birthday") return asBirthday(draft);
  return category === undefined ? draft : { ...draft, category };
}

/** `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` as a wall clock; a date alone at the given time. */
function wallClockOf(local: string, timeIfNone: string): WallClock {
  const [date = "", time = timeIfNone] = local.split("T");
  return { date, time };
}

/** The members taking part whom the form may send: removed members can't take part any more. */
function keptParticipants(event: CalendarEvent): readonly string[] {
  return event.participants
    .filter((participant) => !participant.removed)
    .map((participant) => participant.memberId);
}

function draftOf(event: CalendarEvent, familyZone: string): Draft {
  const start = wallClockOf(event.start, "09:00");
  const end = wallClockOf(event.end, "10:00");
  return {
    title: event.title,
    description: event.description,
    place: event.place,
    placeKind: event.placeLink === null ? "text" : "link",
    placeLink: storedLinkOf(event.placeLink),
    keepsEventLink: event.placeLink !== null,
    category: event.category,
    allDay: event.allDay,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    timeZone: event.timeZone ?? familyZone,
    participants: keptParticipants(event),
    private: event.private,
    repeat: repeatDraftOf(event.repeat),
    birthYear: event.birthYear === null ? "" : String(event.birthYear),
    anchor: start,
  };
}

/** The stored link a resolved one names, while the member may open it; null otherwise. */
function storedLinkOf(link: ResolvedLink | null): StoredLink | null {
  return link?.state === "available" ? { module: link.module, itemId: link.itemId } : null;
}

/** Whether the link picked is the one the event has. */
function sameLink(picked: StoredLink | null, current: ResolvedLink | null): boolean {
  if (picked === null || current === null) return picked === current;
  return (
    current.state === "available" &&
    current.module === picked.module &&
    current.itemId === picked.itemId
  );
}

/**
 * The place as it is sent: the text written, or a link picked with the text empty, as an event
 * has one or the other, never both.
 */
function placeOf(draft: Draft): { readonly place: string; readonly placeLink: StoredLink | null } {
  return draft.placeKind === "link"
    ? { place: "", placeLink: draft.placeLink }
    : { place: draft.place.trim(), placeLink: null };
}

function startOf(draft: Draft): WallClock {
  return { date: draft.startDate, time: draft.allDay ? "00:00" : draft.startTime };
}

function endOf(draft: Draft): WallClock {
  return { date: draft.endDate, time: draft.allDay ? "00:00" : draft.endTime };
}

function whole(clock: WallClock): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(clock.date) && /^\d{2}:\d{2}$/.test(clock.time);
}

/** Whether the end is before the start; an all-day event may end on the day it starts. */
function endsBeforeStart(draft: Draft): boolean {
  const start = startOf(draft);
  const end = endOf(draft);
  return whole(start) && whole(end) && wallMinutes(end) < wallMinutes(start);
}

/** The times as they are sent: dates alone for an all-day event, which has no zone. */
function timesOf(draft: Draft) {
  return draft.allDay
    ? { allDay: true, start: draft.startDate, end: draft.endDate }
    : {
        allDay: false,
        start: `${draft.startDate}T${draft.startTime}`,
        end: `${draft.endDate}T${draft.endTime}`,
        timeZone: draft.timeZone,
      };
}

/**
 * A Birthday's year of birth as it is sent, or null for none; the input's bounds keep it whole and
 * in range, and the server says so when it isn't.
 */
function birthYearOf(draft: Draft): number | null {
  const typed = draft.birthYear.trim();
  return typed === "" ? null : Number(typed);
}

/**
 * The new event, every field given, so the server's defaults never surprise the member; a year of
 * birth for a Birthday alone.
 */
function newEventOf(draft: Draft): CreateCalendarEvent {
  const { place, placeLink } = placeOf(draft);
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    place,
    // A new event has no link unless one is picked.
    ...(placeLink === null ? {} : { placeLink }),
    category: draft.category,
    ...timesOf(draft),
    participants: [...draft.participants],
    ...(draft.private ? { private: true } : {}),
    repeat: repeatOf(draft.repeat),
    ...(draft.category === "birthday" ? { birthYear: birthYearOf(draft) } : {}),
  };
}

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((memberId) => b.includes(memberId));
}

/**
 * What the member changed, alone: a field left as it was isn't sent; the times go together. An
 * event that stops being a Birthday drops its year of birth on the server.
 */
function changesOf(event: CalendarEvent, draft: Draft): CalendarEventChanges {
  const next = newEventOf(draft);
  const birthYear = birthYearOf(draft);
  const timesChanged =
    next.allDay !== event.allDay ||
    next.start !== event.start ||
    next.end !== event.end ||
    (!next.allDay && next.timeZone !== event.timeZone);
  const repeat = next.repeat ?? null;
  const { placeLink } = placeOf(draft);
  const linkKept =
    (draft.placeKind === "link" && draft.keepsEventLink) || sameLink(placeLink, event.placeLink);
  return {
    ...(next.title === event.title ? {} : { title: next.title }),
    ...(next.description === event.description ? {} : { description: next.description }),
    ...(next.place === event.place ? {} : { place: next.place }),
    ...(linkKept ? {} : { placeLink }),
    ...(next.category === event.category ? {} : { category: next.category }),
    ...(timesChanged ? timesOf(draft) : {}),
    ...(sameMembers(draft.participants, keptParticipants(event))
      ? {}
      : { participants: [...draft.participants] }),
    ...(sameRepeat(repeat, event.repeat) ? {} : { repeat }),
    ...(draft.category !== "birthday" || birthYear === event.birthYear ? {} : { birthYear }),
  };
}

/**
 * Whether the repeat changed only as moving the start moved it, onto the new weekday or day of
 * the month, so the occurrence may still be moved alone, without it.
 */
function repeatFollowsStart(event: CalendarEvent, draft: Draft): boolean {
  const followed = withFirstDate(
    repeatDraftOf(event.repeat),
    event.start.slice(0, "YYYY-MM-DD".length),
    draft.startDate,
  );
  return sameRepeat(repeatOf(draft.repeat), repeatOf(followed));
}

/** The changes a scope takes: one occurrence alone keeps the series' repeat. */
function changesFor(scope: EventScope, changes: CalendarEventChanges): CalendarEventChanges {
  if (scope !== "this") return changes;
  const { repeat: _repeat, ...own } = changes;
  return own;
}

/** What a row of the When group says under it: an error, or else a hint. */
interface RowMessage {
  readonly text: string;
  readonly error: boolean;
}

/**
 * The wiring of a date or time input to its row's message: one message for the whole row, as the
 * start or the end is wrong as a whole rather than its date or its time.
 */
function rowWiring(messageId: string, message: RowMessage | undefined) {
  return {
    "aria-describedby": message === undefined ? undefined : messageId,
    "aria-invalid": message?.error === true ? true : undefined,
  };
}

/** A date and its time side by side, on one row at 360px too, with the row's message under them. */
function WhenRow({
  messageId,
  message,
  children,
}: {
  readonly messageId: string;
  readonly message: RowMessage | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldRow>{children}</FieldRow>
      {message === undefined ? null : (
        <p
          id={messageId}
          className={`m-0 type-caption ${message.error ? "text-destructive-text" : "text-subtle-foreground"}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}

/**
 * The place's field: the text written or, while another module offers a picker of places, a
 * place picked there, as the member switches. A link the member can't open, or one with no picker
 * to change it, shows as its chip with Clear.
 */
function PlaceField({
  event,
  draft,
  onChange,
}: {
  readonly event: CalendarEvent | undefined;
  readonly draft: Draft;
  readonly onChange: (fields: Partial<Draft>) => void;
}) {
  const { t } = useTranslation("calendar");
  const picker = usePlacePicker();
  const kept = draft.keepsEventLink ? (event?.placeLink ?? null) : null;
  const showsKept =
    draft.placeKind === "link" &&
    kept !== null &&
    (picker === undefined || kept.state !== "available");
  // Without a picker, a link cleared leaves the text to write.
  const kind = draft.placeKind === "link" && (picker !== undefined || showsKept) ? "link" : "text";
  let control: ReactNode = null;
  if (kind === "text") {
    control = (
      <Field label={t("form.place")} optional={t("form.optional")}>
        <Input
          autoComplete="off"
          maxLength={EVENT_PLACE_MAX_LENGTH}
          value={draft.place}
          onChange={(input) => {
            onChange({ place: input.target.value });
          }}
        />
      </Field>
    );
  } else if (showsKept) {
    control = (
      <div role="group" aria-label={t("form.place")} className="flex min-w-0 flex-col gap-1.5">
        <span className="type-label text-foreground">{t("form.place")}</span>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <ModuleLink link={kept} />
          <Button
            variant="ghost"
            onClick={() => {
              onChange({
                placeLink: null,
                keepsEventLink: false,
                placeKind: picker === undefined ? "text" : "link",
              });
            }}
          >
            {t("form.placeLinkClear")}
          </Button>
        </div>
      </div>
    );
  } else if (picker !== undefined) {
    const { Picker } = picker;
    control = (
      <Field label={t("form.place")} optional={t("form.optional")}>
        <Picker
          value={draft.placeLink}
          onChange={(placeLink) => {
            onChange({ placeLink, keepsEventLink: false });
          }}
        />
      </Field>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {picker === undefined ? null : (
        <SegmentedControl
          aria-label={t("form.placeKind")}
          className="self-start"
          options={[
            { value: "text", label: t("form.placeKinds.text") },
            { value: "link", label: t("form.placeKinds.link") },
          ]}
          value={kind}
          onChange={(value) => {
            onChange({ placeKind: value === "link" ? "link" : "text" });
          }}
        />
      )}
      {control}
    </div>
  );
}

/** Which fields show their errors: each once the member left it, and all of them on submit. */
interface Checked {
  readonly title: boolean;
  readonly when: boolean;
}

export interface EventFormProps {
  /** The event to edit, at the occurrence shown; a new event without it. */
  readonly event?: CalendarEvent;
  /** The family's zone, a new timed event's by default. */
  readonly familyZone: string;
  /** Where a new event starts, picked on the calendar; ignored with `event`. */
  readonly start?: NewEventStart | undefined;
  /** The title a new event starts with; empty by default, and ignored with `event`. */
  readonly title?: string;
  /** The category a new event starts in, a Birthday's presets with it; ignored with `event`. */
  readonly category?: EventCategory | undefined;
  /** The member making or editing the event, who may take part in their private one. */
  readonly memberId: string;
  /** Called with the event as the server answered it, or as it was when nothing changed. */
  readonly onSaved: (event: CalendarEvent) => void;
  /** Called on Cancel, ✕, Escape, a click outside or, on a phone, a drag down. */
  readonly onClose: () => void;
}

/**
 * Makes an event, or edits one, in the one form dialog (a sheet on a phone): its title; When, its
 * dates and times, zone and repeat; Details, its category, a Birthday's year of birth, place
 * (written, or picked where another module offers its places) and description; and Who takes part. A change to a repeating event asks first what it is for.
 * Rendered only while open, so each opening starts from the event as it is.
 */
export function EventForm({
  event,
  familyZone,
  start,
  title = "",
  category,
  memberId,
  onSaved,
  onClose,
}: EventFormProps) {
  const { t } = useTranslation("calendar");
  const participantsId = useId();
  const startMessageId = useId();
  const endMessageId = useId();
  // The member just asked to make or edit the event, so the title takes the focus.
  const titleInput = useRef<HTMLInputElement>(null);
  const participants = useCalendarParticipants();
  const createEvent = useCreateCalendarEvent();
  const changeEvent = useChangeCalendarEvent(event?.id ?? "");
  const save = event === undefined ? createEvent : changeEvent;
  const [draft, setDraft] = useState<Draft>(() =>
    event === undefined ? newDraft(familyZone, start, category, title) : draftOf(event, familyZone),
  );
  const [titleTyped, setTitleTyped] = useState(false);
  const [checked, setChecked] = useState<Checked>({ title: false, when: false });
  const [asking, setAsking] = useState<CalendarEventChanges | undefined>(undefined);
  const [pendingScope, setPendingScope] = useState<EventScope | undefined>(undefined);
  const serverEndRefused = problemTypeOf(save.error) === problemTypes.eventEndsBeforeStart;
  const birthYearRefused = problemTypeOf(save.error) === problemTypes.birthYearNotAllowed;

  const needsTitle = draft.title.trim() === "";
  const startMissing = !whole(startOf(draft));
  const endMissing = !whole(endOf(draft));
  const endTooEarly = endsBeforeStart(draft);
  const startMessage: RowMessage | undefined =
    checked.when && startMissing ? { text: t("form.needsStart"), error: true } : undefined;
  function endMessageOf(): RowMessage | undefined {
    if (checked.when && endMissing) return { text: t("form.needsEnd"), error: true };
    if ((checked.when && endTooEarly) || serverEndRefused) {
      return { text: t("form.endsBeforeStart"), error: true };
    }
    // An all-day event's end is its last day, not the day after.
    return draft.allDay ? { text: t("form.endDateHint"), error: false } : undefined;
  }
  const endMessage = endMessageOf();

  function change(fields: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...fields }));
  }

  /** The start and end show what is wrong with them once the member leaves one of their fields. */
  function checkWhen() {
    setChecked((current) => ({ ...current, when: true }));
  }

  /**
   * Moves the start, and the end with it, so the event keeps its length; a repeat stays on the
   * start's weekday or day. A start not yet whole moves nothing.
   */
  function changeStart(fields: Pick<Partial<Draft>, "startDate" | "startTime">) {
    setDraft((current) => {
      const next = { ...current, ...fields };
      const after = { date: next.startDate, time: next.startTime };
      if (!whole(after)) return next;
      const before = current.anchor;
      const end = { date: current.endDate, time: current.endTime };
      const moved = whole(end)
        ? wallClockAt(wallMinutes(end) + wallMinutes(after) - wallMinutes(before))
        : undefined;
      return {
        ...next,
        ...(moved === undefined ? {} : { endDate: moved.date, endTime: moved.time }),
        repeat: withFirstDate(current.repeat, before.date, after.date),
        anchor: after,
      };
    });
  }

  function toggleParticipant(id: string, chosen: boolean) {
    change({
      participants: chosen
        ? [...draft.participants, id]
        : draft.participants.filter((participant) => participant !== id),
    });
  }

  function submit() {
    setChecked({ title: true, when: true });
    if (needsTitle || startMissing || endMissing || endTooEarly) return;
    if (event === undefined) {
      createEvent.mutate(newEventOf(draft), { onSuccess: onSaved });
      return;
    }
    const changes = changesOf(event, draft);
    if (Object.keys(changes).length === 0) {
      onSaved(event);
      return;
    }
    if (event.repeat === null) {
      changeEvent.mutate({ changes }, { onSuccess: onSaved });
      return;
    }
    changeEvent.reset();
    setAsking(changes);
  }

  function saveFor(scope: EventScope) {
    if (event === undefined || asking === undefined) return;
    setPendingScope(scope);
    changeEvent.mutate(
      {
        scope,
        ...(event.occurrence === null ? {} : { occurrence: event.occurrence }),
        changes: changesFor(scope, asking),
      },
      {
        onSuccess: onSaved,
        onSettled: () => {
          setPendingScope(undefined);
        },
      },
    );
  }

  // The members who may take part, and anyone taking part now who no longer may, so the list
  // never hides someone the event names; the server says why when it is saved.
  const options = (participants.data?.participants ?? []).map((participant) => ({
    memberId: participant.memberId,
    displayName: participant.displayName,
  }));
  for (const participant of event?.participants ?? []) {
    if (
      draft.participants.includes(participant.memberId) &&
      !options.some((option) => option.memberId === participant.memberId)
    ) {
      options.push({ memberId: participant.memberId, displayName: participant.displayName });
    }
  }
  const saveError = save.isError ? eventErrorText(save.error, t, t("form.saveFailed")) : undefined;

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={t(event === undefined ? "form.newTitle" : "form.editTitle")}
        primary={{
          label: t(event === undefined ? "form.create" : "form.save"),
          loading: save.isPending && asking === undefined,
        }}
        cancelLabel={t("form.cancel")}
        closeLabel={t("event.close")}
        // While the scope is asked, its dialog says why saving failed.
        error={
          saveError !== undefined && asking === undefined ? (
            <Alert tone="danger">{saveError}</Alert>
          ) : null
        }
        onSubmit={submit}
        initialFocus={titleInput}
      >
        <Input
          ref={titleInput}
          label={t("form.title")}
          autoComplete="off"
          maxLength={EVENT_TITLE_MAX_LENGTH}
          {...(checked.title && needsTitle ? { error: t("form.needsTitle") } : {})}
          value={draft.title}
          onChange={(input) => {
            change({ title: input.target.value });
            setTitleTyped(true);
          }}
          onBlur={() => {
            if (titleTyped) setChecked((current) => ({ ...current, title: true }));
          }}
        />
        <FieldGroup legend={t("form.groups.when")}>
          <Switch
            label={t("form.allDay")}
            checked={draft.allDay}
            onChange={(allDay) => {
              change({ allDay });
            }}
          />
          <WhenRow messageId={startMessageId} message={startMessage}>
            <Field label={t("form.startDate")} width="md">
              <Input
                type="date"
                {...rowWiring(startMessageId, startMessage)}
                value={draft.startDate}
                onChange={(input) => {
                  changeStart({ startDate: input.target.value });
                }}
                onBlur={checkWhen}
              />
            </Field>
            {draft.allDay ? null : (
              <Field label={t("form.startTime")} width="sm">
                <Input
                  type="time"
                  {...rowWiring(startMessageId, startMessage)}
                  value={draft.startTime}
                  onChange={(input) => {
                    changeStart({ startTime: input.target.value });
                  }}
                  onBlur={checkWhen}
                />
              </Field>
            )}
          </WhenRow>
          <WhenRow messageId={endMessageId} message={endMessage}>
            <Field label={t("form.endDate")} width="md">
              <Input
                type="date"
                min={draft.startDate}
                {...rowWiring(endMessageId, endMessage)}
                value={draft.endDate}
                onChange={(input) => {
                  change({ endDate: input.target.value });
                }}
                onBlur={checkWhen}
              />
            </Field>
            {draft.allDay ? null : (
              <Field label={t("form.endTime")} width="sm">
                <Input
                  type="time"
                  {...rowWiring(endMessageId, endMessage)}
                  value={draft.endTime}
                  onChange={(input) => {
                    change({ endTime: input.target.value });
                  }}
                  onBlur={checkWhen}
                />
              </Field>
            )}
          </WhenRow>
          {draft.allDay ? null : (
            <Select
              label={t("form.timeZone")}
              hint={t("form.timeZoneHint")}
              className="w-field-lg max-w-full"
              value={draft.timeZone}
              options={timeZoneOptions(draft.timeZone)}
              onChange={(timeZone) => {
                change({ timeZone });
              }}
            />
          )}
          <RepeatFields
            repeat={draft.repeat}
            firstDate={draft.startDate}
            onFirstDate
            onChange={(repeat) => {
              change({ repeat });
            }}
          />
        </FieldGroup>
        <FieldGroup legend={t("form.groups.details")}>
          <Field label={t("form.category")} width="md">
            <Select
              value={draft.category}
              options={eventCategories.map((option) => ({
                value: option,
                label: t(`categories.${option}`),
              }))}
              onChange={(value) => {
                const chosen = eventCategories.find((candidate) => candidate === value);
                if (chosen === undefined) return;
                // A new event made a Birthday takes a birthday's day and repeat.
                if (chosen === "birthday" && event === undefined) {
                  setDraft(asBirthday);
                  return;
                }
                change({ category: chosen });
              }}
            />
          </Field>
          {draft.category === "birthday" ? (
            <Field
              label={t("form.birthYear")}
              {...(birthYearRefused
                ? { error: t("form.birthYearNotAllowed", { min: EARLIEST_BIRTH_YEAR }) }
                : { hint: t("form.birthYearHint") })}
            >
              <Input
                type="number"
                // The box alone is a year's width, so the hint keeps the form's.
                className="w-field-xs max-w-full"
                inputMode="numeric"
                min={EARLIEST_BIRTH_YEAR}
                max={draft.startDate.slice(0, "YYYY".length)}
                step={1}
                value={draft.birthYear}
                onChange={(input) => {
                  change({ birthYear: input.target.value });
                }}
              />
            </Field>
          ) : null}
          <PlaceField event={event} draft={draft} onChange={change} />
          <Field label={t("form.description")} optional={t("form.optional")}>
            <Textarea
              rows={3}
              maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
              value={draft.description}
              onChange={(input) => {
                change({ description: input.target.value });
              }}
            />
          </Field>
        </FieldGroup>
        <FieldGroup legend={t("form.groups.who")}>
          {event === undefined ? (
            <Switch
              label={t("form.private")}
              description={t("form.privateHint")}
              checked={draft.private}
              onChange={(chosen) => {
                // Nobody else takes part in a private event.
                change({
                  private: chosen,
                  ...(chosen
                    ? { participants: draft.participants.filter((id) => id === memberId) }
                    : {}),
                });
              }}
            />
          ) : null}
          <div
            role="group"
            aria-labelledby={participantsId}
            className="flex min-w-0 flex-col gap-1.5"
          >
            <span id={participantsId} className="type-label text-foreground">
              {t("form.participants")}
            </span>
            {draft.private ? (
              <span className="type-caption text-subtle-foreground">
                {t("form.participantsPrivate")}
              </span>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {options.map((option) => (
                <Checkbox
                  key={option.memberId}
                  label={option.displayName}
                  // A checkbox as a chip: its whole pill is what the member taps.
                  className="rounded-full border border-solid border-border-strong bg-card pr-3.5 pl-3 has-data-[state=checked]:border-foreground"
                  checked={draft.participants.includes(option.memberId)}
                  disabled={draft.private && option.memberId !== memberId}
                  onChange={(chosen) => {
                    toggleParticipant(option.memberId, chosen);
                  }}
                />
              ))}
            </div>
          </div>
        </FieldGroup>
      </FormDialog>
      {event === undefined ? null : (
        <ScopeDialog
          open={asking !== undefined}
          title={t("scopes.saveTitle")}
          description={t("scopes.saveBody", { title: event.title })}
          // A repeat or a year of birth changes for the series, never one occurrence alone.
          offersThis={
            asking?.birthYear === undefined &&
            (asking?.repeat === undefined || repeatFollowsStart(event, draft))
          }
          pending={pendingScope}
          error={saveError}
          onChoose={saveFor}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </>
  );
}
