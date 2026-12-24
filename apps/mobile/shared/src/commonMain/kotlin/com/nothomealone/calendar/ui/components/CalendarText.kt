package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.startOf
import com.nothomealone.calendar.view.wallClockPlus
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_mobile_profile
import com.nothomealone.resources.calendar_birthdays_turns
import com.nothomealone.text.monthTitle
import com.nothomealone.text.shortMonthName
import com.nothomealone.text.standaloneMonthName
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/*
 * The calendar root's words for days, ranges and items, in the app's language.
 */

/** The month of [date] over the calendar: "December", with its year when that isn't [today]'s. */
@Composable
fun calendarTitle(
    date: LocalDate,
    today: LocalDate,
): String = if (date.year == today.year) stringResource(standaloneMonthName(date.month)) else monthTitle(date.year, date.month)

/** A week in a few letters: "21–27", and across two months "28 Dec – 3 Jan". */
@Composable
fun shortWeek(
    from: LocalDate,
    to: LocalDate,
): String =
    if (from.month == to.month) {
        "${from.day}–${to.day}"
    } else {
        "${from.day} ${stringResource(shortMonthName(from.month))} – ${to.day} ${stringResource(shortMonthName(to.month))}"
    }

/** An item's title: a profile birthday's is "Jan's birthday", any other its own. */
@Composable
fun viewEventTitle(event: ViewEvent): String =
    if (event.target is ViewTarget.Profile) stringResource(Res.string.calendar_birthdays_mobile_profile, event.title) else event.title

/** A timed item's times on its own day: "09:30–10:30". */
fun viewEventTimes(event: ViewEvent): String = "${clockText(event.start.time)}–${clockText(event.end.time)}"

/** Who takes part, by their first names, in the order chosen: "Tomek, Ola". */
fun participantNames(
    event: ViewEvent,
    members: Map<String, Member>,
): String = event.participantIds.mapNotNull { members[it]?.displayName?.let(::greetingName) }.joinToString(", ")

/** When a timed item starts on [day]: "09:30"; one that began the day before is on from midnight. */
fun viewEventStart(
    event: ViewEvent,
    day: LocalDate,
): String = clockText(if (event.start.date < day) LocalTime(0, 0) else event.start.time)

/**
 * When a timed item ends, on [day]: "10:30", or the next morning; null when it ends as it starts or goes on for more
 * than a day yet, where a time alone would mislead.
 */
fun viewEventEnd(
    event: ViewEvent,
    day: LocalDate,
): String? {
    val from = if (event.start.date < day) startOf(day) else event.start
    return clockText(event.end.time).takeIf { event.end > event.start && event.end < wallClockPlus(from, MINUTES_IN_DAY) }
}

private const val MINUTES_IN_DAY = 24 * 60L

/** The line under an item's title: "Turns 9" on a birthday whose year is known, then [peopleAndPlace], but a profile's own. */
@Composable
fun viewEventDetails(
    event: ViewEvent,
    members: Map<String, Member>,
): String {
    val turns = event.turns?.let { pluralStringResource(Res.plurals.calendar_birthdays_turns, it, it) }
    val others = if (event.target is ViewTarget.Profile) "" else peopleAndPlace(event, members)
    return listOfNotNull(turns, others.ifEmpty { null }).joinToString(" · ")
}

/** Who takes part and where: "Ola · Dance studio"; empty when neither is known. */
fun peopleAndPlace(
    event: ViewEvent,
    members: Map<String, Member>,
): String = listOf(participantNames(event, members), event.place).filter(String::isNotBlank).joinToString(" · ")
