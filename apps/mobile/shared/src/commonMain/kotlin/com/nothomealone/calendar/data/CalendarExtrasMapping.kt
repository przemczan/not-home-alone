package com.nothomealone.calendar.data

import com.nothomealone.api.models.AddCalendarEventComment201Response
import com.nothomealone.api.models.GetCalendarReminderSettings200Response
import com.nothomealone.api.models.GetCalendarReminderSettings200ResponseAllDay
import com.nothomealone.api.models.GetCalendarReminderSettings200ResponseTimed
import com.nothomealone.api.models.GetMyCalendarFeedLink200ResponseLink
import com.nothomealone.api.models.GetMyEventReminders200Response
import com.nothomealone.api.models.GetMyEventReminders200ResponseEffective
import com.nothomealone.api.models.GetMyEventReminders200ResponseOwnInner
import com.nothomealone.api.models.GetMyEventReminders200ResponseOwnInnerAnyOf
import com.nothomealone.api.models.GetMyEventReminders200ResponseOwnInnerAnyOf1
import com.nothomealone.api.models.ListCalendarEventComments200ResponseCommentsInner
import com.nothomealone.api.models.ListUpcomingBirthdays200ResponseBirthdaysInner
import com.nothomealone.api.models.ListUpcomingBirthdays200ResponseBirthdaysInnerOneOf
import com.nothomealone.api.models.ListUpcomingBirthdays200ResponseBirthdaysInnerOneOf1
import com.nothomealone.api.models.MakeCalendarFeedLink201Response
import com.nothomealone.api.models.SetCalendarReminderSettings200Response
import com.nothomealone.api.models.SetMyCalendarFeedLink200Response
import com.nothomealone.api.models.SetMyEventReminders200Response
import com.nothomealone.comments.Comment
import kotlinx.datetime.LocalTime

/*
 * The generated API models of birthdays, reminders, comments and the feed link as the app's own
 * (packages/contracts/src/calendar/reminders.ts, feed.ts and routes.ts).
 */

internal fun ListUpcomingBirthdays200ResponseBirthdaysInner.toUpcomingBirthday(): UpcomingBirthday =
    when (val birthday = actualInstance) {
        is ListUpcomingBirthdays200ResponseBirthdaysInnerOneOf -> {
            UpcomingBirthday.Profile(birthday.memberId, birthday.displayName, birthday.date, birthday.turns?.toInt())
        }

        is ListUpcomingBirthdays200ResponseBirthdaysInnerOneOf1 -> {
            UpcomingBirthday.Event(birthday.eventId, birthday.occurrence, birthday.title, birthday.date, birthday.turns?.toInt())
        }

        else -> {
            error("An upcoming birthday of an unknown source: $birthday")
        }
    }

internal fun GetMyEventReminders200ResponseOwnInner.toReminderChoice(): ReminderChoice =
    when (val choice = actualInstance) {
        is GetMyEventReminders200ResponseOwnInnerAnyOf -> ReminderChoice.Timed(choice.minutesBefore)
        is GetMyEventReminders200ResponseOwnInnerAnyOf1 -> ReminderChoice.Day(choice.daysBefore, LocalTime.parse(choice.time))
        else -> error("A reminder of an unknown shape: $choice")
    }

internal fun ReminderChoice.toApiChoice(): GetMyEventReminders200ResponseOwnInner =
    GetMyEventReminders200ResponseOwnInner(
        when (this) {
            is ReminderChoice.Timed -> GetMyEventReminders200ResponseOwnInnerAnyOf(minutesBefore)
            is ReminderChoice.Day -> GetMyEventReminders200ResponseOwnInnerAnyOf1(daysBefore, time.toReminderTime())
        },
    )

internal fun GetMyEventReminders200Response.toMyEventReminders(): MyEventReminders =
    myEventReminders(own, kind == GetMyEventReminders200Response.Kind.allDay, effective)

internal fun SetMyEventReminders200Response.toMyEventReminders(): MyEventReminders =
    myEventReminders(own, kind == SetMyEventReminders200Response.Kind.allDay, effective)

private fun myEventReminders(
    own: List<GetMyEventReminders200ResponseOwnInner>?,
    allDay: Boolean,
    effective: GetMyEventReminders200ResponseEffective,
): MyEventReminders =
    MyEventReminders(
        own = own?.map { it.toReminderChoice() },
        kind = if (allDay) ReminderKind.AllDay else ReminderKind.Timed,
        source =
            when (effective.source) {
                GetMyEventReminders200ResponseEffective.Source.own -> ReminderSource.Own
                GetMyEventReminders200ResponseEffective.Source.default -> ReminderSource.Default
                GetMyEventReminders200ResponseEffective.Source.birthday -> ReminderSource.Birthday
                GetMyEventReminders200ResponseEffective.Source.none -> ReminderSource.None
            },
        effective = effective.choices.map { it.toReminderChoice() },
    )

internal fun GetCalendarReminderSettings200Response.toReminderSettings(): CalendarReminderSettings =
    CalendarReminderSettings(timed?.toTimed(), allDay?.toDay(), birthdays?.toDay())

internal fun SetCalendarReminderSettings200Response.toReminderSettings(): CalendarReminderSettings =
    CalendarReminderSettings(timed?.toTimed(), allDay?.toDay(), birthdays?.toDay())

/** The settings as the server takes them; the route takes the same shape it answers. */
internal fun CalendarReminderSettings.toApi(): GetCalendarReminderSettings200Response =
    GetCalendarReminderSettings200Response(
        timed = timed?.let { GetCalendarReminderSettings200ResponseTimed(it.minutesBefore) },
        allDay = allDay?.toApiDay(),
        birthdays = birthdays?.toApiDay(),
    )

private fun GetCalendarReminderSettings200ResponseTimed.toTimed() = ReminderChoice.Timed(minutesBefore)

private fun GetCalendarReminderSettings200ResponseAllDay.toDay() = ReminderChoice.Day(daysBefore, LocalTime.parse(time))

private fun ReminderChoice.Day.toApiDay() = GetCalendarReminderSettings200ResponseAllDay(daysBefore, time.toReminderTime())

/** A reminder's time as the server takes it, `HH:MM`. */
private fun LocalTime.toReminderTime(): String = "${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}"

internal fun ListCalendarEventComments200ResponseCommentsInner.toComment(): Comment = Comment(id, authorId, body, createdAt)

internal fun AddCalendarEventComment201Response.toComment(): Comment = Comment(id, authorId, body, createdAt)

internal fun GetMyCalendarFeedLink200ResponseLink.toFeedLink(): CalendarFeedLink =
    CalendarFeedLink(onlyTakingPart, createdAt, lastFetchedAt)

internal fun SetMyCalendarFeedLink200Response.toFeedLink(): CalendarFeedLink = CalendarFeedLink(onlyTakingPart, createdAt, lastFetchedAt)

internal fun MakeCalendarFeedLink201Response.toMadeFeedLink(): MadeCalendarFeedLink =
    MadeCalendarFeedLink(url, webcalUrl, onlyTakingPart, createdAt)
