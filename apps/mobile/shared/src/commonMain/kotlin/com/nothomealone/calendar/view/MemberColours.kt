package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.CalendarItem
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import kotlinx.datetime.LocalDate

/*
 * Each member's colour on the calendar, as the web's member-colours.ts: an item is drawn in the colour of the
 * members it belongs to, and the member filter keeps the items of the members ticked.
 */

/** The members' colours (such as `teal` or `#3a7bd5`) by id, in family order: the order they were added. */
typealias MemberColours = Map<String, String>

/** The colours of [members], in the order given, which is the family's. */
fun memberColoursOf(members: List<Member>): MemberColours = members.associate { it.id to it.colour }

/**
 * The members an item belongs to: those taking part, or its owner when nobody does; a profile birthday belongs to
 * its member. An outside calendar's event belongs to nobody.
 */
fun membersOf(item: CalendarItem): List<String> =
    when (item) {
        is CalendarItem.ProfileBirthday -> listOf(item.memberId)
        is CalendarItem.Occurrence -> item.participantIds.ifEmpty { listOf(item.ownerId) }
        is CalendarItem.OutsideEvent -> emptyList()
    }

/** An item's colours: the one it is drawn in, and a dot for each member it belongs to. */
data class ItemColours(
    /** The first member's, in family order; null, the neutral tone, when none is known. */
    val colour: String?,
    val dots: List<String>,
)

/**
 * The colours of the members [item] belongs to, in family order: it is drawn in the first one's, with a dot for
 * each. A member [colours] doesn't know, such as one not loaded yet, has none.
 */
fun coloursOf(
    item: CalendarItem,
    colours: MemberColours,
): ItemColours {
    val belongsTo = membersOf(item).toSet()
    val dots = colours.filterKeys { it in belongsTo }.values.toList()
    return ItemColours(colour = dots.firstOrNull(), dots = dots)
}

/** The most dots a day of the compact month shows. */
const val MAX_DAY_DOTS = 4

/** A dot under a day: a member's colour, or an [outside] calendar's, which is drawn hollow. */
data class DayDot(
    /** Null, the neutral tone, for an outside calendar not loaded yet. */
    val colour: String?,
    val outside: Boolean = false,
)

/**
 * Each day's dots on the compact month, once each, at most [MAX_DAY_DOTS]: the colours of the members [events]
 * belong to, in the order given, then those of the outside calendars.
 */
fun dotsByDay(events: List<ViewEvent>): Map<LocalDate, List<DayDot>> {
    val byDay = mutableMapOf<LocalDate, MutableSet<DayDot>>()
    val (outside, members) = events.partition { it.outside != null }
    for (event in members + outside) {
        val dots = event.outside?.let { listOf(DayDot(it.colour, outside = true)) } ?: event.dots.map { DayDot(it) }
        for (day in event.days()) byDay.getOrPut(day) { linkedSetOf() }.addAll(dots)
    }
    return byDay.mapValues { (_, dots) -> dots.take(MAX_DAY_DOTS) }
}

/** The members whose events the filter offers: those not removed. */
fun pickableMembers(members: List<Member>): List<Member> = members.filter { it.state != MemberState.Removed }

/**
 * The members whose events the calendar keeps, in the order ticked; none ticked is "Show all". It
 * applies at once, to the items already loaded.
 */
data class MemberFilter(
    val picked: List<String> = emptyList(),
) {
    /** Whether "Show all" is on: nobody ticked. */
    val showsAll: Boolean get() = picked.isEmpty()

    fun isPicked(memberId: String): Boolean = memberId in picked

    /** Ticks [memberId], or unticks them when ticked. */
    fun toggled(memberId: String): MemberFilter = MemberFilter(if (isPicked(memberId)) picked - memberId else picked + memberId)

    /** Only those ticked who are still among [members], so one removed since hides nothing; all of them until any are loaded. */
    fun among(members: List<Member>): MemberFilter =
        if (members.isEmpty()) this else MemberFilter(picked.filter { id -> members.any { it.id == id } })

    /**
     * The items of the members ticked: the events any of them takes part in, or owns when nobody takes part.
     * Profile birthdays always stay, outside events never do, and "Show all" keeps everything.
     */
    fun <T : CalendarItem> applyTo(items: List<T>): List<T> {
        if (showsAll) return items
        return items.filter { item ->
            item is CalendarItem.ProfileBirthday || membersOf(item).any { it in picked }
        }
    }

    companion object {
        val ShowAll: MemberFilter = MemberFilter()
    }
}
