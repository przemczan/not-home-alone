package com.nothomealone.calendar.data

import kotlinx.datetime.LocalDate

/** A birthday on a day ahead (calendar decision 0010), as Upcoming birthdays and Today's card list them. */
sealed interface UpcomingBirthday {
    val date: LocalDate

    /** The age turned that day, when the year of birth is known. */
    val turns: Int?

    /** A member's profile birthday, which opens their profile. */
    data class Profile(
        val memberId: String,
        val displayName: String,
        override val date: LocalDate,
        override val turns: Int?,
    ) : UpcomingBirthday

    /** A Birthday event made in the calendar, which opens its sheet at [occurrence]. */
    data class Event(
        val eventId: String,
        val occurrence: String?,
        val title: String,
        override val date: LocalDate,
        override val turns: Int?,
    ) : UpcomingBirthday
}
