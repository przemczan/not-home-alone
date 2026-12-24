package com.nothomealone.calendar.data

import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOf2
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.api.retryAt
import io.ktor.util.reflect.typeInfo
import kotlinx.serialization.Serializable
import kotlin.time.Instant

/**
 * An outside calendar as every route of them answers it, read by the app instead of the generated models: those
 * are one class per route, and refuse the whole list for an error code newer than the app.
 */
@Serializable
private data class OutsideCalendarBody(
    val id: String,
    val name: String,
    val colour: String,
    val private: Boolean,
    val hidden: Boolean,
    val owner: OwnerBody,
    val lastUpdatedAt: Instant?,
    val error: String?,
    val skippedEvents: Int,
    val refreshing: Boolean,
) {
    @Serializable
    data class OwnerBody(
        val memberId: String?,
        val displayName: String,
        val removed: Boolean,
    )

    fun toOutsideCalendar(): OutsideCalendar =
        OutsideCalendar(
            id = id,
            name = name,
            colour = colour,
            private = private,
            hidden = hidden,
            owner = OutsideCalendarOwner(owner.memberId, owner.displayName, owner.removed),
            lastUpdatedAt = lastUpdatedAt,
            error = error?.let(OutsideCalendarError::of),
            skippedEvents = skippedEvents,
            refreshing = refreshing,
        )
}

@Serializable
private data class OutsideCalendarsBody(
    val calendars: List<OutsideCalendarBody>,
)

internal suspend fun HttpResponse<*>.toOutsideCalendar(): OutsideCalendar =
    typedBody<OutsideCalendarBody>(typeInfo<OutsideCalendarBody>()).toOutsideCalendar()

internal suspend fun HttpResponse<*>.toOutsideCalendars(): List<OutsideCalendar> =
    typedBody<OutsideCalendarsBody>(typeInfo<OutsideCalendarsBody>()).calendars.map { it.toOutsideCalendar() }

internal fun ListCalendarOccurrences200ResponseOccurrencesInnerOneOf2.toOutsideEvent(): CalendarItem.OutsideEvent =
    CalendarItem.OutsideEvent(
        id = id,
        calendarId = calendarId,
        title = title,
        place = place,
        description = description,
        allDay = allDay,
        start = start,
        end = end,
        startsAt = startsAt,
        endsAt = endsAt,
    )

/** Runs [send], turning a problem the screens have words for into [OutsideCalendarException]. */
internal inline fun <T> refusedOutsideCalendar(send: () -> T): T =
    try {
        send()
    } catch (problem: ApiProblemException) {
        throw problem.outsideCalendarRefusal()?.let { OutsideCalendarException(it, problem) } ?: problem
    }

internal fun ApiProblemException.outsideCalendarRefusal(): OutsideCalendarRefusal? =
    when (problem.type) {
        "/problems/outside-calendar-link-not-allowed" -> OutsideCalendarRefusal.LinkNotAllowed
        "/problems/too-many-outside-calendars" -> OutsideCalendarRefusal.TooManyCalendars
        ProblemTypes.FORBIDDEN -> OutsideCalendarRefusal.Forbidden
        ProblemTypes.RATE_LIMITED -> OutsideCalendarRefusal.RateLimited(retryAt(this))
        else -> null
    }
