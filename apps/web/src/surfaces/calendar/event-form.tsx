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
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Select,
  Switch,
  Textarea,
} from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useCalendarParticipants,
  useChangeCalendarEvent,
  useCreateCalendarEvent,
} from "../../api/calendar.ts";
import { problemTypeOf } from "../../shell/errors.ts";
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

interface Draft {
  readonly title: string;
  readonly description: string;
  readonly place: string;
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
): Draft {
  const hour = nextHour(familyZone);
  const start =
    picked === undefined
      ? hour
      : { date: picked.start.date, time: picked.allDay ? hour.time : picked.start.time };
  const end = wallClockAt(wallMinutes(start) + NEW_EVENT_MINUTES);
  const draft: Draft = {
    title: "",
    description: "",
    place: "",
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
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    place: draft.place.trim(),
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
  return {
    ...(next.title === event.title ? {} : { title: next.title }),
    ...(next.description === event.description ? {} : { description: next.description }),
    ...(next.place === event.place ? {} : { place: next.place }),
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

export interface EventFormProps {
  /** The event to edit, at the occurrence shown; a new event without it. */
  readonly event?: CalendarEvent;
  /** The family's zone, a new timed event's by default. */
  readonly familyZone: string;
  /** Where a new event starts, picked on the calendar; ignored with `event`. */
  readonly start?: NewEventStart | undefined;
  /** The category a new event starts in, a Birthday's presets with it; ignored with `event`. */
  readonly category?: EventCategory | undefined;
  /** The member making or editing the event, who may take part in their private one. */
  readonly memberId: string;
  /** Called with the event to open, as the server answered it. */
  readonly onSaved: (event: CalendarEvent) => void;
  readonly onCancel: () => void;
}

/**
 * Makes an event, or edits one: its title, when, its zone, category, place, description, who takes
 * part and how it repeats, and a Birthday's year of birth. A change to a repeating event asks first
 * what it is for.
 */
export function EventForm({
  event,
  familyZone,
  start,
  category,
  memberId,
  onSaved,
  onCancel,
}: EventFormProps) {
  const { t } = useTranslation("calendar");
  const participantsId = useId();
  const participants = useCalendarParticipants();
  const createEvent = useCreateCalendarEvent();
  const changeEvent = useChangeCalendarEvent(event?.id ?? "");
  const save = event === undefined ? createEvent : changeEvent;
  const [draft, setDraft] = useState<Draft>(() =>
    event === undefined ? newDraft(familyZone, start, category) : draftOf(event, familyZone),
  );
  const [asking, setAsking] = useState<CalendarEventChanges | undefined>(undefined);
  const [pendingScope, setPendingScope] = useState<EventScope | undefined>(undefined);
  const endTooEarly = endsBeforeStart(draft);
  const serverEndRefused = problemTypeOf(save.error) === problemTypes.eventEndsBeforeStart;
  const birthYearRefused = problemTypeOf(save.error) === problemTypes.birthYearNotAllowed;

  function change(fields: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...fields }));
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

  function toggleParticipant(id: string, checked: boolean) {
    change({
      participants: checked
        ? [...draft.participants, id]
        : draft.participants.filter((chosen) => chosen !== id),
    });
  }

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (draft.title.trim() === "" || endTooEarly) return;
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
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-5">
        <Input
          label={t("form.title")}
          autoComplete="off"
          // The member just asked to make or edit the event, so the title takes the focus.
          autoFocus
          maxLength={EVENT_TITLE_MAX_LENGTH}
          required
          value={draft.title}
          onChange={(input) => {
            change({ title: input.target.value });
          }}
        />
        <Switch
          label={t("form.allDay")}
          checked={draft.allDay}
          onChange={(allDay) => {
            change({ allDay });
          }}
        />
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            type="date"
            label={t("form.startDate")}
            required
            value={draft.startDate}
            onChange={(input) => {
              changeStart({ startDate: input.target.value });
            }}
          />
          {draft.allDay ? null : (
            <Input
              type="time"
              label={t("form.startTime")}
              required
              value={draft.startTime}
              onChange={(input) => {
                changeStart({ startTime: input.target.value });
              }}
            />
          )}
          <Input
            type="date"
            label={t("form.endDate")}
            required
            min={draft.startDate}
            {...(draft.allDay ? { hint: t("form.endDateHint") } : {})}
            {...(endTooEarly || serverEndRefused ? { error: t("form.endsBeforeStart") } : {})}
            value={draft.endDate}
            onChange={(input) => {
              change({ endDate: input.target.value });
            }}
          />
          {draft.allDay ? null : (
            <Input
              type="time"
              label={t("form.endTime")}
              required
              value={draft.endTime}
              onChange={(input) => {
                change({ endTime: input.target.value });
              }}
            />
          )}
          {draft.allDay ? null : (
            <Select
              label={t("form.timeZone")}
              hint={t("form.timeZoneHint")}
              value={draft.timeZone}
              options={timeZoneOptions(draft.timeZone)}
              onChange={(timeZone) => {
                change({ timeZone });
              }}
            />
          )}
        </div>
        <RepeatFields
          repeat={draft.repeat}
          firstDate={draft.startDate}
          onFirstDate
          onChange={(repeat) => {
            change({ repeat });
          }}
        />
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label={t("form.category")}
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
          <Input
            label={t("form.place")}
            autoComplete="off"
            maxLength={EVENT_PLACE_MAX_LENGTH}
            value={draft.place}
            onChange={(input) => {
              change({ place: input.target.value });
            }}
          />
        </div>
        {draft.category === "birthday" ? (
          <Input
            type="number"
            label={t("form.birthYear")}
            hint={t("form.birthYearHint")}
            className="w-40"
            inputMode="numeric"
            min={EARLIEST_BIRTH_YEAR}
            max={draft.startDate.slice(0, "YYYY".length)}
            step={1}
            {...(birthYearRefused
              ? { error: t("form.birthYearNotAllowed", { min: EARLIEST_BIRTH_YEAR }) }
              : {})}
            value={draft.birthYear}
            onChange={(input) => {
              change({ birthYear: input.target.value });
            }}
          />
        ) : null}
        <Textarea
          label={t("form.description")}
          rows={3}
          maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
          value={draft.description}
          onChange={(input) => {
            change({ description: input.target.value });
          }}
        />
        {event === undefined ? (
          <Switch
            label={t("form.private")}
            description={t("form.privateHint")}
            checked={draft.private}
            onChange={(checked) => {
              // Nobody else takes part in a private event.
              change({
                private: checked,
                ...(checked
                  ? { participants: draft.participants.filter((chosen) => chosen === memberId) }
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
            <span className="type-body-sm text-subtle-foreground">
              {t("form.participantsPrivate")}
            </span>
          ) : null}
          <div className="flex flex-wrap gap-x-4">
            {options.map((option) => (
              <Checkbox
                key={option.memberId}
                label={option.displayName}
                checked={draft.participants.includes(option.memberId)}
                disabled={draft.private && option.memberId !== memberId}
                onChange={(checked) => {
                  toggleParticipant(option.memberId, checked);
                }}
              />
            ))}
          </div>
        </div>
        {saveError !== undefined && asking === undefined ? (
          <Alert tone="danger">{saveError}</Alert>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={save.isPending && asking === undefined}>
            {t(event === undefined ? "form.create" : "form.save")}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            {t("form.cancel")}
          </Button>
        </div>
      </form>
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
