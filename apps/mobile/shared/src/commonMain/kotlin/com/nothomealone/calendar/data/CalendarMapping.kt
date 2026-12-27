package com.nothomealone.calendar.data

import com.nothomealone.api.models.ChangeCalendarEvent200Response
import com.nothomealone.api.models.ChangeCalendarEventRequestChanges
import com.nothomealone.api.models.CreateCalendarEvent201Response
import com.nothomealone.api.models.CreateCalendarEvent201ResponseParticipantsInner
import com.nothomealone.api.models.CreateCalendarEventRequest
import com.nothomealone.api.models.CreateCalendarEventRequestRepeat
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOf
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOf1
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOf2
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOf3
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOfEnds
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOfEndsOneOf
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOfEndsOneOf1
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOfEndsOneOf2
import com.nothomealone.api.models.GetCalendarEvent200Response
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInner
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOf
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOf1
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOf2
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink
import com.nothomealone.api.models.ListCalendarParticipants200ResponseParticipantsInner
import com.nothomealone.api.models.SearchCalendarEvents200Response
import com.nothomealone.api.models.SearchCalendarEvents200ResponseOccurrencesInner
import com.nothomealone.api.models.ShareCalendarEvent200Response
import com.nothomealone.links.toApiStoredLink
import com.nothomealone.links.toResolvedLink
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.madeThroughOf
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.isoDayNumber
import kotlin.time.Instant

/** An occurrence, a profile birthday or an outside event, by the kind the server answered. */
internal fun ListCalendarOccurrences200ResponseOccurrencesInner.toCalendarItem(): CalendarItem =
    when (val item = actualInstance) {
        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOf -> item.toOccurrence()
        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOf1 -> item.toProfileBirthday()
        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOf2 -> item.toOutsideEvent()
        else -> error("The server answered an unknown kind of calendar item")
    }

private fun ListCalendarOccurrences200ResponseOccurrencesInnerOneOf.toOccurrence(): CalendarItem.Occurrence =
    CalendarItem.Occurrence(
        eventId = eventId,
        occurrence = occurrence,
        title = title,
        place = place,
        category = EventCategory.of(category.value),
        private = `private`,
        ownerId = ownerId,
        participantIds = participantIds.filterNotNull(),
        repeats = repeats,
        allDay = allDay,
        start = start,
        end = end,
        timeZone = timeZone,
        startsAt = startsAt,
        endsAt = endsAt,
        turns = turns?.toInt(),
        placeLink = placeLink?.toResolvedLink(),
    )

internal fun SearchCalendarEvents200Response.toFoundEvents(): FoundEvents =
    FoundEvents(events = occurrences.map { it.toOccurrence() }, total = total.toInt())

private fun SearchCalendarEvents200ResponseOccurrencesInner.toOccurrence(): CalendarItem.Occurrence =
    CalendarItem.Occurrence(
        eventId = eventId,
        occurrence = occurrence,
        title = title,
        place = place,
        category = EventCategory.of(category.value),
        private = `private`,
        ownerId = ownerId,
        participantIds = participantIds,
        repeats = repeats,
        allDay = allDay,
        start = start,
        end = end,
        timeZone = timeZone,
        startsAt = startsAt,
        endsAt = endsAt,
        turns = turns?.toInt(),
        placeLink = placeLink?.toResolvedLink(),
    )

private fun ListCalendarOccurrences200ResponseOccurrencesInnerOneOf1.toProfileBirthday(): CalendarItem.ProfileBirthday =
    CalendarItem.ProfileBirthday(id = id, memberId = memberId, displayName = displayName, date = date, turns = turns?.toInt())

/** A member who may take part; one with no id, which the server never answers, is left out. */
internal fun ListCalendarParticipants200ResponseParticipantsInner.toCalendarParticipant(): CalendarParticipant? =
    memberId?.let { CalendarParticipant(it, displayName) }

// The generator makes one class per route for the same event; each maps through the fields they share.

internal fun GetCalendarEvent200Response.toCalendarEvent(): CalendarEvent =
    eventOf(
        id,
        occurrence,
        title,
        description,
        place,
        category.value,
        `private`,
        ownerId,
        participants,
        allDay,
        start,
        end,
        timeZone,
        startsAt,
        endsAt,
        repeat,
        changed,
        birthYear?.toInt(),
        placeLink,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
        updatedAt,
    )

internal fun CreateCalendarEvent201Response.toCalendarEvent(): CalendarEvent =
    eventOf(
        id,
        occurrence,
        title,
        description,
        place,
        category.value,
        `private`,
        ownerId,
        participants,
        allDay,
        start,
        end,
        timeZone,
        startsAt,
        endsAt,
        repeat,
        changed,
        birthYear?.toInt(),
        placeLink,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
        updatedAt,
    )

internal fun ChangeCalendarEvent200Response.toCalendarEvent(): CalendarEvent =
    eventOf(
        id,
        occurrence,
        title,
        description,
        place,
        category.value,
        `private`,
        ownerId,
        participants,
        allDay,
        start,
        end,
        timeZone,
        startsAt,
        endsAt,
        repeat,
        changed,
        birthYear?.toInt(),
        placeLink,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
        updatedAt,
    )

internal fun ShareCalendarEvent200Response.toCalendarEvent(): CalendarEvent =
    eventOf(
        id,
        occurrence,
        title,
        description,
        place,
        category.value,
        `private`,
        ownerId,
        participants,
        allDay,
        start,
        end,
        timeZone,
        startsAt,
        endsAt,
        repeat,
        changed,
        birthYear?.toInt(),
        placeLink,
        madeThroughOf(addedThrough, changedThrough),
        createdAt,
        updatedAt,
    )

@Suppress("LongParameterList")
private fun eventOf(
    id: String,
    occurrence: String?,
    title: String,
    description: String,
    place: String,
    category: String,
    private: Boolean,
    ownerId: String,
    participants: List<CreateCalendarEvent201ResponseParticipantsInner>,
    allDay: Boolean,
    start: String,
    end: String,
    timeZone: String?,
    startsAt: Instant?,
    endsAt: Instant?,
    repeat: CreateCalendarEventRequestRepeat?,
    changed: Boolean,
    birthYear: Int?,
    placeLink: ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink?,
    madeThrough: MadeThrough,
    createdAt: Instant,
    updatedAt: Instant,
): CalendarEvent =
    CalendarEvent(
        id = id,
        occurrence = occurrence,
        title = title,
        description = description,
        place = place,
        category = EventCategory.of(category),
        private = private,
        ownerId = ownerId,
        participants = participants.mapNotNull { it.toEventParticipant() },
        allDay = allDay,
        start = start,
        end = end,
        timeZone = timeZone,
        startsAt = startsAt,
        endsAt = endsAt,
        repeat = repeat?.toRepeat(),
        changed = changed,
        birthYear = birthYear,
        placeLink = placeLink?.toResolvedLink(),
        madeThrough = madeThrough,
        createdAt = createdAt,
        updatedAt = updatedAt,
    )

private fun CreateCalendarEvent201ResponseParticipantsInner.toEventParticipant(): EventParticipant? =
    memberId?.let { EventParticipant(it, displayName, removed) }

/** The server's repeat rule as the app's [Repeat]. */
internal fun CreateCalendarEventRequestRepeat.toRepeat(): Repeat =
    when (val rule = actualInstance) {
        is CreateCalendarEventRequestRepeatOneOf -> {
            Repeat.Daily(rule.interval, rule.ends.toRepeatEnd())
        }

        is CreateCalendarEventRequestRepeatOneOf1 -> {
            Repeat.Weekly(rule.interval, rule.weekdays.map(::DayOfWeek).toSet(), rule.ends.toRepeatEnd())
        }

        is CreateCalendarEventRequestRepeatOneOf2 -> {
            Repeat.Monthly(rule.interval, rule.dayOfMonth, rule.ends.toRepeatEnd())
        }

        is CreateCalendarEventRequestRepeatOneOf3 -> {
            Repeat.Yearly(rule.interval, rule.ends.toRepeatEnd())
        }

        else -> {
            error("The server answered an unknown repeat rule")
        }
    }

private fun CreateCalendarEventRequestRepeatOneOfEnds.toRepeatEnd(): RepeatEnd =
    when (val end = actualInstance) {
        is CreateCalendarEventRequestRepeatOneOfEndsOneOf -> RepeatEnd.Never
        is CreateCalendarEventRequestRepeatOneOfEndsOneOf1 -> RepeatEnd.On(end.date)
        is CreateCalendarEventRequestRepeatOneOfEndsOneOf2 -> RepeatEnd.After(end.times)
        else -> error("The server answered an unknown end of a repeat")
    }

/** The app's [Repeat] as the server's rule; weekdays are ISO numbers, 1 Monday to 7 Sunday, in order. */
internal fun Repeat.toApiRepeat(): CreateCalendarEventRequestRepeat {
    val ends = ends.toApiRepeatEnd()
    val rule =
        when (this) {
            is Repeat.Daily -> {
                CreateCalendarEventRequestRepeatOneOf(CreateCalendarEventRequestRepeatOneOf.Unit.day, interval, ends)
            }

            is Repeat.Weekly -> {
                CreateCalendarEventRequestRepeatOneOf1(
                    CreateCalendarEventRequestRepeatOneOf1.Unit.week,
                    interval,
                    weekdays.map { it.isoDayNumber }.sorted(),
                    ends,
                )
            }

            is Repeat.Monthly -> {
                CreateCalendarEventRequestRepeatOneOf2(CreateCalendarEventRequestRepeatOneOf2.Unit.month, interval, dayOfMonth, ends)
            }

            is Repeat.Yearly -> {
                CreateCalendarEventRequestRepeatOneOf3(CreateCalendarEventRequestRepeatOneOf3.Unit.year, interval, ends)
            }
        }
    return CreateCalendarEventRequestRepeat(rule)
}

private fun RepeatEnd.toApiRepeatEnd(): CreateCalendarEventRequestRepeatOneOfEnds =
    CreateCalendarEventRequestRepeatOneOfEnds(
        when (this) {
            RepeatEnd.Never -> {
                CreateCalendarEventRequestRepeatOneOfEndsOneOf(CreateCalendarEventRequestRepeatOneOfEndsOneOf.Kind.never)
            }

            is RepeatEnd.On -> {
                CreateCalendarEventRequestRepeatOneOfEndsOneOf1(CreateCalendarEventRequestRepeatOneOfEndsOneOf1.Kind.on, date)
            }

            is RepeatEnd.After -> {
                CreateCalendarEventRequestRepeatOneOfEndsOneOf2(CreateCalendarEventRequestRepeatOneOfEndsOneOf2.Kind.after, times)
            }
        },
    )

/** The new event as the server takes it; an all-day event sends no zone, and a field left null is left out. */
internal fun NewCalendarEvent.toCreateRequest(): CreateCalendarEventRequest =
    CreateCalendarEventRequest(
        title = title,
        allDay = allDay,
        start = start,
        end = end,
        description = description,
        place = place,
        placeLink = placeLink?.toApiStoredLink(),
        category = CreateCalendarEventRequest.Category.valueOf(category.apiValue),
        timeZone = timeZone.takeUnless { allDay },
        participants = participantIds,
        `private` = private,
        repeat = repeat?.toApiRepeat(),
        birthYear = birthYear?.toLong(),
    )

/**
 * The fields set in [CalendarEventChanges], as the generated model holds them. A cleared field is null here
 * as much as one left as it is: [changeRequestBody] tells them apart.
 */
internal fun CalendarEventChanges.toApiChanges(): ChangeCalendarEventRequestChanges =
    ChangeCalendarEventRequestChanges(
        title = title,
        description = description,
        place = place,
        placeLink = placeLink?.value?.toApiStoredLink(),
        category = category?.let { ChangeCalendarEventRequestChanges.Category.valueOf(it.apiValue) },
        allDay = allDay,
        start = start,
        end = end,
        timeZone = timeZone,
        participants = participantIds,
        repeat = repeat?.value?.toApiRepeat(),
        birthYear = birthYear?.value?.toLong(),
    )
