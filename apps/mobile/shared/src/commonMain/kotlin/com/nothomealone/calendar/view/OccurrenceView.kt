package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.links.ResolvedLink
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/*
 * The calendar's items as the views draw them, as the web's occurrence-view.ts: on the wall clock of the zone
 * shown, never as moments, so the times of the device's or the family's clock show whatever the device's own
 * zone.
 */

/** What tapping an item opens. */
sealed interface ViewTarget {
    /** Unique among the items shown, for the lists' keys. */
    val key: String

    /** An event's screen, at [occurrence] when it repeats. */
    data class Event(
        val eventId: String,
        val occurrence: String?,
    ) : ViewTarget {
        override val key: String get() = "event/$eventId/${occurrence ?: "-"}"
    }

    /** A member's profile, where their profile birthday is changed. */
    data class Profile(
        val memberId: String,
    ) : ViewTarget {
        override val key: String get() = "member/$memberId"
    }

    /**
     * An outside calendar's event, read-only. [id] changes with each refresh of its calendar, so what is open is
     * found again by the rest ([outsideEventFor]).
     */
    data class OutsideEvent(
        val id: String,
        val calendarId: String,
        /** On the event's own wall clock, as the server gives it. */
        val start: String,
        val title: String,
    ) : ViewTarget {
        override val key: String get() = "outside/$id"
    }
}

/** The outside calendar an event comes from, which marks it wherever it shows. */
data class OutsideSource(
    val calendarId: String,
    /** The calendar's name; null while the calendars aren't loaded. */
    val name: String?,
    /** The calendar's colour, only ever drawn as an outline; null, the neutral tone, while not loaded. */
    val colour: String?,
    /** The event's description, as plain text; empty for none. */
    val description: String,
)

/**
 * One item as the views draw it. Its times are wall-clock times of the zone shown; an all-day item's are the
 * midnights of its first day and of the day after its last, as its [end] is exclusive.
 */
data class ViewEvent(
    val target: ViewTarget,
    /** The event's title, or the member's name on a profile birthday; the screens add the cake and the age. */
    val title: String,
    /**
     * Where it is: its text, or its place link's title while the member may open it; empty when not given, and on a
     * profile birthday.
     */
    val place: String,
    val allDay: Boolean,
    val start: LocalDateTime,
    val end: LocalDateTime,
    /** The colour name it is drawn in; null for the neutral tone. */
    val colour: String?,
    /** A dot per member it belongs to, for the compact month. */
    val dots: List<String>,
    val private: Boolean,
    /** A Birthday event or a profile birthday. */
    val birthday: Boolean,
    /** On a birthday, the age turned that day when the year of birth is known. */
    val turns: Int?,
    /** The members taking part, in the order chosen; a profile birthday's member. */
    val participantIds: List<String>,
    /** Where an outside event comes from; null for the family's own. Its [title] may be empty, and it has no [colour]. */
    val outside: OutsideSource? = null,
) {
    val key: String get() = target.key

    /** Whether it falls on [day]: it starts on it, though it may end as it starts, or before it and ends after it starts. */
    fun fallsOn(day: LocalDate): Boolean = start.date == day || (start < startOf(day) && end > startOf(day))

    /** The days it covers; one that ends as it starts still covers its day. */
    fun days(): List<LocalDate> {
        val last = if (end > start) end else wallClockPlus(start, 1)
        return generateSequence(start.date, ::dayAfter).takeWhile { startOf(it) < last }.toList()
    }
}

/** An all-day item's times: its dates, the same everywhere, the end the day after the last. */
private fun allDayTimes(
    first: LocalDate,
    last: LocalDate,
): Pair<LocalDateTime, LocalDateTime> = startOf(first) to startOf(dayAfter(last))

/** An event's times: an all-day one's dates from [start] to [end], or a timed one's moments on [shownZone]'s wall clock. */
private fun eventTimes(
    allDay: Boolean,
    start: String,
    end: String,
    startsAt: Instant?,
    endsAt: Instant?,
    shownZone: TimeZone,
): Pair<LocalDateTime, LocalDateTime> {
    if (allDay || startsAt == null || endsAt == null) {
        return allDayTimes(eventLocalTimeOf(start).date, eventLocalTimeOf(end).date)
    }
    return wallClockIn(startsAt, shownZone) to wallClockIn(endsAt, shownZone)
}

private fun viewEventOf(
    occurrence: CalendarItem.Occurrence,
    shownZone: TimeZone,
    colours: MemberColours,
): ViewEvent {
    val (start, end) =
        with(occurrence) { eventTimes(allDay, this.start, this.end, startsAt, endsAt, shownZone) }
    val itemColours = coloursOf(occurrence, colours)
    return ViewEvent(
        target = ViewTarget.Event(occurrence.eventId, occurrence.occurrence),
        title = occurrence.title,
        place = occurrence.place.ifEmpty { (occurrence.placeLink as? ResolvedLink.Available)?.title.orEmpty() },
        allDay = occurrence.allDay,
        start = start,
        end = end,
        colour = itemColours.colour,
        dots = itemColours.dots,
        private = occurrence.private,
        birthday = occurrence.category == EventCategory.Birthday,
        turns = occurrence.turns,
        participantIds = occurrence.participantIds,
    )
}

/** A member's profile birthday: their day, in their colour, opening their profile, where it is changed. */
private fun viewEventOf(
    birthday: CalendarItem.ProfileBirthday,
    colours: MemberColours,
): ViewEvent {
    val (start, end) = allDayTimes(birthday.date, birthday.date)
    val itemColours = coloursOf(birthday, colours)
    return ViewEvent(
        target = ViewTarget.Profile(birthday.memberId),
        title = birthday.displayName,
        place = "",
        allDay = true,
        start = start,
        end = end,
        colour = itemColours.colour,
        dots = itemColours.dots,
        private = false,
        birthday = true,
        turns = birthday.turns,
        participantIds = listOf(birthday.memberId),
    )
}

/** An outside calendar's event: nobody's, so with no member's colour, marked with its [calendar]. */
private fun viewEventOf(
    event: CalendarItem.OutsideEvent,
    shownZone: TimeZone,
    calendar: OutsideCalendar?,
): ViewEvent {
    val (start, end) = with(event) { eventTimes(allDay, this.start, this.end, startsAt, endsAt, shownZone) }
    return ViewEvent(
        target = ViewTarget.OutsideEvent(event.id, event.calendarId, event.start, event.title),
        title = event.title,
        place = event.place,
        allDay = event.allDay,
        start = start,
        end = end,
        colour = null,
        dots = emptyList(),
        private = calendar?.private ?: false,
        birthday = false,
        turns = null,
        participantIds = emptyList(),
        outside = OutsideSource(event.calendarId, calendar?.name, calendar?.colour, event.description),
    )
}

/**
 * The event [target] names among [events], whatever its id is now: its calendar may have been refreshed since
 * [target] was made. Null when it is gone.
 */
fun outsideEventFor(
    target: ViewTarget.OutsideEvent,
    events: List<ViewEvent>,
): ViewEvent? {
    val same = events.filter { (it.target as? ViewTarget.OutsideEvent)?.copy(id = target.id) == target }
    return same.firstOrNull { it.target == target } ?: same.firstOrNull()
}

/**
 * The occurrences, profile birthdays and outside events as the views draw them, on the wall clock of [shownZone]:
 * each in the colour of the members it belongs to, an outside event marked with its calendar of
 * [outsideCalendars].
 */
fun viewEventsOf(
    items: List<CalendarItem>,
    shownZone: TimeZone,
    colours: MemberColours,
    outsideCalendars: List<OutsideCalendar> = emptyList(),
): List<ViewEvent> {
    val calendars = outsideCalendars.associateBy { it.id }
    return items.map { item ->
        when (item) {
            is CalendarItem.Occurrence -> viewEventOf(item, shownZone, colours)
            is CalendarItem.ProfileBirthday -> viewEventOf(item, colours)
            is CalendarItem.OutsideEvent -> viewEventOf(item, shownZone, calendars[item.calendarId])
        }
    }
}

/** The views' order: all-day first, then by start, the longer first, then by title. */
private val viewOrder: Comparator<ViewEvent> =
    compareBy<ViewEvent> { !it.allDay }
        .thenBy { it.start }
        .thenByDescending { it.end }
        .thenBy { it.title }

/**
 * The items on [day], in the views' order: all-day first, then by start. With [birthdaysFirst], as the agenda
 * and the month list the picked day, the birthdays come before the rest.
 */
fun eventsOn(
    events: List<ViewEvent>,
    day: LocalDate,
    birthdaysFirst: Boolean = false,
): List<ViewEvent> {
    val order = if (birthdaysFirst) compareBy<ViewEvent> { !it.birthday }.then(viewOrder) else viewOrder
    return events.filter { it.fallsOn(day) }.sortedWith(order)
}

private const val MINUTES_IN_DAY = 24 * 60

/** The room the shortest item takes, as one that ends as it starts is still drawn and must not cover its neighbour. */
private const val SHORTEST_BLOCK_MINUTES = 20

/**
 * A timed item's block in a day's column of the Week and Day views: the minutes of the day it spans, and the
 * [column] of [columns] it takes beside the blocks it overlaps.
 */
data class TimedBlock(
    val event: ViewEvent,
    /** From the day's midnight; 0 when it began the day before. */
    val startMinute: Int,
    /** At least [SHORTEST_BLOCK_MINUTES] on, and up to [MINUTES_IN_DAY] when it goes on into the next day. */
    val endMinute: Int,
    val column: Int,
    val columns: Int,
)

/** A timed item's minutes on one day. */
private data class DaySpan(
    val event: ViewEvent,
    val start: Int,
    val end: Int,
)

private fun minuteOfDay(
    clock: LocalDateTime,
    day: LocalDate,
): Int = wallMinutesBetween(startOf(day), clock).coerceIn(0L, MINUTES_IN_DAY.toLong()).toInt()

/**
 * The timed items on [day] as blocks side by side: each overlapping group shares the column's width, a block
 * taking the first column free when it starts, the earlier and the longer first.
 */
fun timedBlocksOn(
    events: List<ViewEvent>,
    day: LocalDate,
): List<TimedBlock> {
    val groups = mutableListOf<MutableList<DaySpan>>()
    var groupEnd = -1
    for (event in eventsOn(events.filterNot { it.allDay }, day)) {
        val start = minuteOfDay(event.start, day)
        val shortestEnd = (start + SHORTEST_BLOCK_MINUTES).coerceAtMost(MINUTES_IN_DAY)
        val span = DaySpan(event, start, maxOf(minuteOfDay(event.end, day), shortestEnd))
        if (span.start >= groupEnd) groups.add(mutableListOf())
        groups.last().add(span)
        groupEnd = maxOf(groupEnd, span.end)
    }
    return groups.flatMap(::blocksOf)
}

/** One overlapping group's blocks: each in the first column whose last block has ended. */
private fun blocksOf(group: List<DaySpan>): List<TimedBlock> {
    val columnEnds = mutableListOf<Int>()
    val columns =
        group.map { span ->
            val free = columnEnds.indexOfFirst { it <= span.start }
            if (free == -1) {
                columnEnds.add(span.end)
                columnEnds.lastIndex
            } else {
                columnEnds[free] = span.end
                free
            }
        }
    return group.zip(columns) { span, column -> TimedBlock(span.event, span.start, span.end, column, columnEnds.size) }
}

/** What stands in a day's column once no more than some blocks go side by side: an item, or those left out. */
sealed interface DayBlock {
    val startMinute: Int
    val endMinute: Int
    val column: Int
    val columns: Int

    data class Item(
        val block: TimedBlock,
    ) : DayBlock {
        override val startMinute: Int get() = block.startMinute
        override val endMinute: Int get() = block.endMinute
        override val column: Int get() = block.column
        override val columns: Int get() = block.columns
    }

    /** "2 more": [events] that overlap one another, with no room of their own. */
    data class More(
        val events: List<ViewEvent>,
        override val startMinute: Int,
        override val endMinute: Int,
        override val column: Int,
        override val columns: Int,
    ) : DayBlock
}

/**
 * [timedBlocksOn] with at most [maxColumns] side by side: where more overlap, the last column stands for those that
 * don't fit, each run of overlapping ones as one [DayBlock.More].
 */
fun dayBlocksOn(
    events: List<ViewEvent>,
    day: LocalDate,
    maxColumns: Int,
): List<DayBlock> {
    val (fitting, crowded) = timedBlocksOn(events, day).partition { it.columns <= maxColumns }
    val last = maxColumns - 1
    val (kept, rest) = crowded.map { it.copy(columns = maxColumns) }.partition { it.column < last }
    val runs = mutableListOf<MutableList<TimedBlock>>()
    for (block in rest.sortedBy { it.startMinute }) {
        if (runs.isEmpty() || block.startMinute >= runs.last().maxOf { it.endMinute }) runs.add(mutableListOf())
        runs.last().add(block)
    }
    val stacked =
        runs.map { run ->
            run.singleOrNull()?.let { DayBlock.Item(it.copy(column = last)) }
                ?: DayBlock.More(run.map { it.event }, run.first().startMinute, run.maxOf { it.endMinute }, last, maxColumns)
        }
    return ((fitting + kept).map(DayBlock::Item) + stacked).sortedWith(compareBy({ it.startMinute }, { it.column }))
}
