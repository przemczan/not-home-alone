package com.nothomealone.notes.ui.history

import androidx.compose.runtime.Composable
import com.nothomealone.chat.ui.dayAndMonth
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_today
import com.nothomealone.resources.common_moments_yesterday
import com.nothomealone.resources.mobile_dates_with_time
import com.nothomealone.resources.notes_mobile_history_you
import com.nothomealone.resources.notes_note_unknown_member
import com.nothomealone.states.clockTime
import com.nothomealone.today.greetingName
import com.nothomealone.today.weekdayName
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** When a version was saved: "Today, 08:40", "Sunday, 18:20" within the week, then "14 December, 19:12". */
@Composable
internal fun versionTime(
    savedAt: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val date = savedAt.toLocalDateTime(timeZone).date
    val today = now.toLocalDateTime(timeZone).date
    val daysAgo = date.daysUntil(today)
    val day =
        when {
            daysAgo <= 0 -> stringResource(Res.string.common_moments_today)
            daysAgo == 1 -> stringResource(Res.string.common_moments_yesterday)
            daysAgo < WEEK -> stringResource(weekdayName(date.dayOfWeek))
            else -> dayAndMonth(date, today)
        }
    return stringResource(Res.string.mobile_dates_with_time, day, clockTime(savedAt, timeZone))
}

/** The first name of who saved a version, "You" for the member themselves, or that they left the family. */
@Composable
internal fun saverName(
    saver: Member?,
    viewerId: String?,
): String =
    when {
        saver == null -> stringResource(Res.string.notes_note_unknown_member)
        saver.id == viewerId -> stringResource(Res.string.notes_mobile_history_you)
        else -> greetingName(saver.displayName)
    }

private const val WEEK = 7
