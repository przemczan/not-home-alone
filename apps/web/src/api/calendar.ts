import {
  CALENDAR_MODULE_KEY,
  calendarFeedRoutes,
  calendarRoutes,
  outsideCalendarRoutes,
  type AddOutsideCalendar,
  type CalendarEvent,
  type CalendarReminderSettings,
  type ChangeCalendarEvent,
  type ChangeOutsideCalendar,
  type CreateCalendarEvent,
  type EventReminderChoice,
  type EventScope,
  type OutsideCalendar,
  type OutsideCalendarList,
  type OwnReminders,
} from "@nothomealone/contracts";
import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/**
 * Every query of the calendar starts with the module's key, so the live-updates provider refetches
 * them all when the module is switched or the member's permission on it changes.
 */
export const calendarQueryKey = [CALENDAR_MODULE_KEY] as const;

/** Every list of occurrences, whatever its range, zone and filter. */
export const occurrencesQueryKey = [...calendarQueryKey, "occurrences"] as const;

/** What a list of occurrences covers: the days `from` to `to`, cut in `timeZone`. */
export interface OccurrenceRange {
  /** `YYYY-MM-DD`. */
  readonly from: string;
  /** `YYYY-MM-DD`, not before `from`. */
  readonly to: string;
  readonly timeZone: string;
  /** Only the events the member takes part in. */
  readonly takingPart: boolean;
}

export function occurrenceListQueryKey(range: OccurrenceRange) {
  return [
    ...occurrencesQueryKey,
    range.from,
    range.to,
    range.timeZone,
    range.takingPart ? "taking-part" : "every",
  ] as const;
}

/** Every query of one event, at any of its occurrences. */
export function calendarEventQueryKey(eventId: string) {
  return [...calendarQueryKey, "events", eventId] as const;
}

/** One event at one occurrence; its first, or the event itself, without one. */
export function calendarOccurrenceQueryKey(eventId: string, occurrence: string | undefined) {
  return [...calendarEventQueryKey(eventId), occurrence ?? "first"] as const;
}

/** The member's own reminders on an event, at any of its occurrences. */
export function myEventRemindersQueryKey(eventId: string) {
  return [...calendarEventQueryKey(eventId), "my-reminders"] as const;
}

/** The member's own reminders on an event, and the ones they get at one occurrence. */
export function myOccurrenceRemindersQueryKey(eventId: string, occurrence: string | undefined) {
  return [...myEventRemindersQueryKey(eventId), occurrence ?? "first"] as const;
}

/** An event's comments, at any of its occurrences. */
export function eventCommentsQueryKey(eventId: string) {
  return [...calendarEventQueryKey(eventId), "comments"] as const;
}

/** The comments one occurrence of an event shows; its first's without one. */
export function occurrenceCommentsQueryKey(eventId: string, occurrence: string | undefined) {
  return [...eventCommentsQueryKey(eventId), occurrence ?? "first"] as const;
}

/** The member's default calendar reminders. */
export const calendarReminderSettingsQueryKey = [...calendarQueryKey, "reminder-settings"] as const;

/** Every list of birthdays, whatever its range. */
export const birthdaysQueryKey = [...calendarQueryKey, "birthdays"] as const;

/** The days a list of birthdays covers, both included, `YYYY-MM-DD`. */
export interface BirthdayRange {
  readonly from: string;
  readonly to: string;
}

/** The members who may take part in an event. */
export const calendarParticipantsQueryKey = [...calendarQueryKey, "participants"] as const;

/**
 * The occurrences of the events the member sees in a range, those of the outside calendars they
 * don't hide included, by start; nothing is fetched until the range is known. Another range or
 * filter keeps the occurrences shown until its own load.
 */
export function useOccurrences(range: OccurrenceRange | undefined) {
  return useQuery({
    queryKey: range === undefined ? occurrencesQueryKey : occurrenceListQueryKey(range),
    placeholderData: keepPreviousData,
    queryFn:
      range === undefined
        ? skipToken
        : () =>
            callRoute(calendarRoutes.listCalendarOccurrences, {
              query: {
                from: range.from,
                to: range.to,
                timeZone: range.timeZone,
                outside: "true",
                ...(range.takingPart ? { takingPart: "true" as const } : {}),
              },
            }),
  });
}

/**
 * The birthdays on the days of a range, by date then name: every member's profile birthday, and
 * the occurrences of the Birthday events the member sees.
 */
export function useUpcomingBirthdays(range: BirthdayRange) {
  return useQuery({
    queryKey: [...birthdaysQueryKey, range.from, range.to],
    // At midnight the range moves on: the birthdays stay shown until the new day's load.
    placeholderData: keepPreviousData,
    queryFn: () =>
      callRoute(calendarRoutes.listUpcomingBirthdays, {
        query: { from: range.from, to: range.to },
      }),
  });
}

/** An event at one occurrence; another member's private event, or a deleted one, is `not-found`. */
export function calendarEventQuery(eventId: string, occurrence: string | undefined) {
  return queryOptions({
    queryKey: calendarOccurrenceQueryKey(eventId, occurrence),
    queryFn: () =>
      callRoute(calendarRoutes.getCalendarEvent, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
      }),
  });
}

export function useCalendarEvent(eventId: string, occurrence: string | undefined) {
  return useQuery(calendarEventQuery(eventId, occurrence));
}

/** The members who may take part, by display name. */
export function useCalendarParticipants() {
  return useQuery({
    queryKey: calendarParticipantsQueryKey,
    queryFn: () => callRoute(calendarRoutes.listCalendarParticipants),
  });
}

/** Makes an event; the lists are refetched rather than patched, so the server's order holds. */
export function useCreateCalendarEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (event: CreateCalendarEvent) =>
      callRoute(calendarRoutes.createCalendarEvent, { body: event }),
    onSuccess: (event) => rememberEvent(queryClient, event),
  });
}

/**
 * Changes an event, one occurrence, the ones from it on, or the series. Every occurrence of the
 * event may change, so its queries go stale; for `following` the answer is a new event.
 */
export function useChangeCalendarEvent(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeCalendarEvent) =>
      callRoute(calendarRoutes.changeCalendarEvent, { params: { eventId }, body: change }),
    onSuccess: (event) => {
      // Stale, not refetched now: the occurrence open may be gone, as a split or a moved series
      // leaves it, and the screen opens the answered one instead.
      void queryClient.invalidateQueries({
        queryKey: calendarEventQueryKey(eventId),
        refetchType: "none",
      });
      return rememberEvent(queryClient, event);
    },
  });
}

/** What to delete of an event: the whole of it, or of a repeating one a scope from an occurrence. */
export interface EventDeletion {
  readonly scope?: EventScope;
  readonly occurrence?: string;
}

/** Deletes an event, one occurrence, the ones from it on, or the series. */
export function useDeleteCalendarEvent(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (deletion: EventDeletion) =>
      callRoute(calendarRoutes.deleteCalendarEvent, {
        params: { eventId },
        query: {
          ...(deletion.scope === undefined ? {} : { scope: deletion.scope }),
          ...(deletion.occurrence === undefined ? {} : { occurrence: deletion.occurrence }),
        },
      }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: calendarEventQueryKey(eventId) });
      return invalidateLists(queryClient);
    },
  });
}

/** Shares the member's private event with everyone who sees the calendar. */
export function useShareCalendarEvent(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(calendarRoutes.shareCalendarEvent, { params: { eventId } }),
    onSuccess: async (event) => {
      await queryClient.invalidateQueries({ queryKey: calendarEventQueryKey(eventId) });
      return rememberEvent(queryClient, event);
    },
  });
}

/**
 * The member's default reminders: 1 hour before a timed event, the day before at 18:00 for an
 * all-day one and on the day at 08:00 for a birthday, until they change them.
 */
export function useCalendarReminderSettings() {
  return useQuery({
    queryKey: calendarReminderSettingsQueryKey,
    queryFn: () => callRoute(calendarRoutes.getCalendarReminderSettings),
  });
}

/** Saves the member's default reminders; the server re-times their reminders of every event. */
export function useSetCalendarReminderSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: CalendarReminderSettings) =>
      callRoute(calendarRoutes.setCalendarReminderSettings, { body: settings }),
    onSuccess: (settings) => {
      queryClient.setQueryData(calendarReminderSettingsQueryKey, settings);
      // Every event's reminders may follow the defaults, so each is read again when next shown.
      return queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[3] === "my-reminders",
        refetchType: "none",
      });
    },
  });
}

/** The member's own reminders on an event and the ones they get at an occurrence; its first without one. */
export function useMyEventReminders(eventId: string, occurrence: string | undefined) {
  return useQuery({
    queryKey: myOccurrenceRemindersQueryKey(eventId, occurrence),
    queryFn: () =>
      callRoute(calendarRoutes.getMyEventReminders, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
      }),
  });
}

/**
 * Sets the member's own reminders on an event, for every repeat of it; none turns them off.
 * Answers their reminders at the occurrence shown.
 */
export function useSetMyEventReminders(eventId: string, occurrence: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (choices: readonly EventReminderChoice[]) =>
      callRoute(calendarRoutes.setMyEventReminders, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
        body: { choices: [...choices] },
      }),
    onSuccess: (reminders) => rememberMyReminders(queryClient, eventId, occurrence, reminders),
  });
}

/** Takes the member back to their default reminders on an event. */
export function useResetMyEventReminders(eventId: string, occurrence: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callRoute(calendarRoutes.resetMyEventReminders, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
      }),
    onSuccess: (reminders) => rememberMyReminders(queryClient, eventId, occurrence, reminders),
  });
}

/**
 * The comments an occurrence shows, oldest first, all at once: a changed occurrence's own,
 * otherwise the event's or series'; its first's without one.
 */
export function useCalendarEventComments(eventId: string, occurrence: string | undefined) {
  return useQuery({
    queryKey: occurrenceCommentsQueryKey(eventId, occurrence),
    queryFn: () =>
      callRoute(calendarRoutes.listCalendarEventComments, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
      }),
  });
}

/**
 * Comments on the occurrence shown, its mentions written as tokens in `body`
 * (`serializeCommentBody`).
 */
export function useAddCalendarComment(eventId: string, occurrence: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      callRoute(calendarRoutes.addCalendarEventComment, {
        params: { eventId },
        query: occurrence === undefined ? {} : { occurrence },
        body: { body },
      }),
    onSuccess: () => invalidateComments(queryClient, eventId),
  });
}

/** Deletes a comment on the event or one of its occurrences: its author's, a Parent's or an admin's. */
export function useDeleteCalendarComment(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) =>
      callRoute(calendarRoutes.deleteCalendarEventComment, { params: { eventId, commentId } }),
    // A comment deleted meanwhile by someone else is gone either way: the list shows it so.
    onSettled: () => invalidateComments(queryClient, eventId),
  });
}

/** Every occurrence's comments of the event, as a series' comment shows at each of them. */
function invalidateComments(queryClient: QueryClient, eventId: string) {
  return queryClient.invalidateQueries({ queryKey: eventCommentsQueryKey(eventId) });
}

/**
 * Keeps the member's reminders as the server answered them at the occurrence shown; their own
 * apply to every repeat, so the other occurrences' are read again when next shown.
 */
async function rememberMyReminders(
  queryClient: QueryClient,
  eventId: string,
  occurrence: string | undefined,
  reminders: OwnReminders,
) {
  await queryClient.invalidateQueries({
    queryKey: myEventRemindersQueryKey(eventId),
    refetchType: "none",
  });
  queryClient.setQueryData(myOccurrenceRemindersQueryKey(eventId, occurrence), reminders);
}

/**
 * Keeps the event as the server answered it, at its occurrence, and refetches the lists of
 * occurrences and of birthdays.
 */
function rememberEvent(queryClient: QueryClient, event: CalendarEvent) {
  queryClient.setQueryData(
    calendarOccurrenceQueryKey(event.id, event.occurrence ?? undefined),
    event,
  );
  return invalidateLists(queryClient);
}

function invalidateLists(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: occurrencesQueryKey }),
    queryClient.invalidateQueries({ queryKey: birthdaysQueryKey }),
  ]);
}

/** The member's own feed link, and every member's for an admin. */
export const calendarFeedLinkQueryKey = [...calendarQueryKey, "feed-link"] as const;
export const calendarFeedLinksQueryKey = [...calendarQueryKey, "feed-links"] as const;

/** Whether the member has a feed link, and when it was made and last fetched; never its address. */
export function useMyCalendarFeedLink() {
  return useQuery({
    queryKey: calendarFeedLinkQueryKey,
    queryFn: () => callRoute(calendarFeedRoutes.getMyCalendarFeedLink),
  });
}

/** Makes the member a new feed link, ending the old one; answers its address this once. */
export function useMakeCalendarFeedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (onlyTakingPart: boolean) =>
      callRoute(calendarFeedRoutes.makeCalendarFeedLink, { body: { onlyTakingPart } }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: calendarFeedLinkQueryKey }),
        queryClient.invalidateQueries({ queryKey: calendarFeedLinksQueryKey }),
      ]),
  });
}

/** Sets whether the feed holds only the events the member takes part in. */
export function useSetMyCalendarFeedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (onlyTakingPart: boolean) =>
      callRoute(calendarFeedRoutes.setMyCalendarFeedLink, { body: { onlyTakingPart } }),
    onSuccess: (link) => {
      queryClient.setQueryData(calendarFeedLinkQueryKey, { link });
    },
  });
}

/** Ends the member's feed link, with no new one. */
export function useTurnOffCalendarFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(calendarFeedRoutes.turnOffCalendarFeed),
    onSuccess: () => {
      queryClient.setQueryData(calendarFeedLinkQueryKey, { link: null });
      return queryClient.invalidateQueries({ queryKey: calendarFeedLinksQueryKey });
    },
  });
}

/** Every member's feed link. Admins only. */
export function useCalendarFeedLinks(enabled: boolean) {
  return useQuery({
    queryKey: calendarFeedLinksQueryKey,
    queryFn: enabled ? () => callRoute(calendarFeedRoutes.listCalendarFeedLinks) : skipToken,
  });
}

/** Ends a member's feed link. */
export function useEndMemberCalendarFeedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      callRoute(calendarFeedRoutes.endMemberCalendarFeedLink, { params: { memberId } }),
    // Gone either way: ended now, or already (not-found).
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: calendarFeedLinksQueryKey }),
        queryClient.invalidateQueries({ queryKey: calendarFeedLinkQueryKey }),
      ]),
  });
}

/** The shared ones first, then the member's private ones, each by name as the server lists them. */
function sharedFirst({ calendars }: OutsideCalendarList): OutsideCalendarList {
  return { calendars: calendars.toSorted((a, b) => Number(a.private) - Number(b.private)) };
}

/** The outside calendars the member sees, hidden ones too; never with their links. */
export const outsideCalendarsQueryKey = [...calendarQueryKey, "outside-calendars"] as const;

export function useOutsideCalendars() {
  return useQuery({
    queryKey: outsideCalendarsQueryKey,
    queryFn: () => callRoute(outsideCalendarRoutes.listOutsideCalendars),
    select: sharedFirst,
  });
}

/**
 * Adds an outside calendar; its events come with its first refresh, which a live event tells of.
 * The link is in the mutation's variables, so the mutation is dropped as soon as its form closes.
 */
export function useAddOutsideCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (calendar: AddOutsideCalendar) =>
      callRoute(outsideCalendarRoutes.addOutsideCalendar, { body: calendar }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
  });
}

/** Changes an outside calendar's name and colour, or replaces its link, dropped as an added one is. */
export function useChangeOutsideCalendar(calendarId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (change: ChangeOutsideCalendar) =>
      callRoute(outsideCalendarRoutes.changeOutsideCalendar, {
        params: { calendarId },
        body: change,
      }),
    onSuccess: (calendar) => {
      rememberOutsideCalendar(queryClient, calendar);
      // A new name moves it in the list, and a new link's refresh may already have ended.
      void queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
  });
}

/** Shares the member's private outside calendar with the family, for good. */
export function useShareOutsideCalendar(calendarId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callRoute(outsideCalendarRoutes.shareOutsideCalendar, { params: { calendarId } }),
    onSuccess: (calendar) => {
      rememberOutsideCalendar(queryClient, calendar);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
  });
}

/** Asks for an outside calendar's refresh; a live event tells when it ended. */
export function useRefreshOutsideCalendar(calendarId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callRoute(outsideCalendarRoutes.refreshOutsideCalendar, { params: { calendarId } }),
    onSuccess: (calendar) => {
      rememberOutsideCalendar(queryClient, calendar);
      // A quick refresh may end, its live event included, before this answer arrives.
      void queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
  });
}

/** Removes an outside calendar and its events for everyone. */
export function useRemoveOutsideCalendar(calendarId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callRoute(outsideCalendarRoutes.removeOutsideCalendar, { params: { calendarId } }),
    // Gone either way: removed now, or already by someone else (not-found).
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
        queryClient.invalidateQueries({ queryKey: occurrencesQueryKey }),
      ]),
  });
}

const hideOutsideCalendarMutationKey = [...outsideCalendarsQueryKey, "hide"] as const;

/**
 * Hides an outside calendar from the member alone, or shows it again. The list says so at once,
 * and goes back if the server refuses. The server leaves a hidden calendar's events out, so the
 * events of one shown again come with the refetch.
 */
export function useHideOutsideCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: hideOutsideCalendarMutationKey,
    mutationFn: ({ calendarId, hidden }: { calendarId: string; hidden: boolean }) =>
      callRoute(outsideCalendarRoutes.hideOutsideCalendar, {
        params: { calendarId },
        body: { hidden },
      }),
    onMutate: async ({ calendarId, hidden }) => {
      // A list on its way would bring the old choice back.
      await queryClient.cancelQueries({ queryKey: outsideCalendarsQueryKey });
      changeListedCalendar(queryClient, calendarId, (calendar) => ({ ...calendar, hidden }));
    },
    onError: (_error, { calendarId, hidden }) => {
      changeListedCalendar(queryClient, calendarId, (calendar) => ({
        ...calendar,
        hidden: !hidden,
      }));
    },
    onSettled: async () => {
      // While another choice is still being saved, a refetch would bring its old one back: the last
      // one to settle refetches for all.
      if (queryClient.isMutating({ mutationKey: hideOutsideCalendarMutationKey }) > 1) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: outsideCalendarsQueryKey }),
        queryClient.invalidateQueries({ queryKey: occurrencesQueryKey }),
      ]);
    },
  });
}

/** Keeps an outside calendar in the list as the server answered it. */
function rememberOutsideCalendar(queryClient: QueryClient, answered: OutsideCalendar) {
  changeListedCalendar(queryClient, answered.id, () => answered);
}

function changeListedCalendar(
  queryClient: QueryClient,
  calendarId: string,
  change: (calendar: OutsideCalendar) => OutsideCalendar,
) {
  queryClient.setQueryData<OutsideCalendarList>(
    outsideCalendarsQueryKey,
    (list) =>
      list && {
        calendars: list.calendars.map((calendar) =>
          calendar.id === calendarId ? change(calendar) : calendar,
        ),
      },
  );
}
