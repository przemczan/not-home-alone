package com.nothomealone.calendar.ui.outside

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.data.OUTSIDE_CALENDARS_MAX
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.calendar.data.OutsideCalendarError
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.chat.ui.dayAndMonth
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_outside_ask_owner
import com.nothomealone.resources.calendar_outside_ask_parent
import com.nothomealone.resources.calendar_outside_count
import com.nothomealone.resources.calendar_outside_errors_access_denied_fix
import com.nothomealone.resources.calendar_outside_errors_access_denied_title
import com.nothomealone.resources.calendar_outside_errors_address_not_allowed_fix
import com.nothomealone.resources.calendar_outside_errors_address_not_allowed_title
import com.nothomealone.resources.calendar_outside_errors_file_too_large_fix
import com.nothomealone.resources.calendar_outside_errors_file_too_large_title
import com.nothomealone.resources.calendar_outside_errors_link_unreadable_fix
import com.nothomealone.resources.calendar_outside_errors_link_unreadable_title
import com.nothomealone.resources.calendar_outside_errors_not_acalendar_fix
import com.nothomealone.resources.calendar_outside_errors_not_acalendar_title
import com.nothomealone.resources.calendar_outside_errors_not_found_fix
import com.nothomealone.resources.calendar_outside_errors_not_found_title
import com.nothomealone.resources.calendar_outside_errors_reading_failed_fix
import com.nothomealone.resources.calendar_outside_errors_reading_failed_title
import com.nothomealone.resources.calendar_outside_errors_reading_timed_out_fix
import com.nothomealone.resources.calendar_outside_errors_reading_timed_out_title
import com.nothomealone.resources.calendar_outside_errors_timed_out_fix
import com.nothomealone.resources.calendar_outside_errors_timed_out_title
import com.nothomealone.resources.calendar_outside_errors_too_many_events_fix
import com.nothomealone.resources.calendar_outside_errors_too_many_events_title
import com.nothomealone.resources.calendar_outside_errors_too_many_occurrences_fix
import com.nothomealone.resources.calendar_outside_errors_too_many_occurrences_title
import com.nothomealone.resources.calendar_outside_errors_too_many_redirects_fix
import com.nothomealone.resources.calendar_outside_errors_too_many_redirects_title
import com.nothomealone.resources.calendar_outside_errors_unexpected_answer_fix
import com.nothomealone.resources.calendar_outside_errors_unexpected_answer_title
import com.nothomealone.resources.calendar_outside_errors_unknown_fix
import com.nothomealone.resources.calendar_outside_errors_unknown_title
import com.nothomealone.resources.calendar_outside_errors_unreachable_fix
import com.nothomealone.resources.calendar_outside_errors_unreachable_title
import com.nothomealone.resources.calendar_outside_most
import com.nothomealone.resources.calendar_outside_none_yet
import com.nothomealone.resources.calendar_outside_not_updated
import com.nothomealone.resources.calendar_outside_notices_added
import com.nothomealone.resources.calendar_outside_notices_did_not_update
import com.nothomealone.resources.calendar_outside_notices_gone
import com.nothomealone.resources.calendar_outside_notices_new_link
import com.nothomealone.resources.calendar_outside_notices_removed
import com.nothomealone.resources.calendar_outside_notices_saved
import com.nothomealone.resources.calendar_outside_notices_shared
import com.nothomealone.resources.calendar_outside_panel_only_you
import com.nothomealone.resources.calendar_outside_panel_shared_by
import com.nothomealone.resources.calendar_outside_panel_shared_by_you
import com.nothomealone.resources.calendar_outside_refused_forbidden
import com.nothomealone.resources.calendar_outside_refused_link
import com.nothomealone.resources.calendar_outside_refused_too_many_title
import com.nothomealone.resources.calendar_outside_refused_too_often
import com.nothomealone.resources.calendar_outside_refused_too_often_no_time
import com.nothomealone.resources.calendar_outside_when_day
import com.nothomealone.resources.calendar_outside_when_today
import com.nothomealone.resources.calendar_outside_when_yesterday
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/*
 * What the screens say of an outside calendar.
 */

/** When the calendar was last updated, in the middle of a sentence: "today at 09:12", "3 December at 07:10". */
@Composable
internal fun updatedWhen(
    at: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val moment = wallClockIn(at, timeZone)
    val today = wallClockIn(now, timeZone).date
    val time = clockText(moment.time)
    return when (moment.date.daysUntil(today)) {
        0 -> stringResource(Res.string.calendar_outside_when_today, time)
        1 -> stringResource(Res.string.calendar_outside_when_yesterday, time)
        else -> stringResource(Res.string.calendar_outside_when_day, dayAndMonth(moment.date, today), time)
    }
}

/** "Shared with the family · added by Tomek", or that only the member sees it. */
@Composable
internal fun ownerLine(
    calendar: OutsideCalendar,
    memberId: String?,
): String =
    when {
        calendar.private -> stringResource(Res.string.calendar_outside_panel_only_you)
        calendar.owner.memberId == memberId -> stringResource(Res.string.calendar_outside_panel_shared_by_you)
        else -> stringResource(Res.string.calendar_outside_panel_shared_by, calendar.owner.displayName)
    }

/** What went wrong with a calendar's last refresh, in a few words. */
internal fun errorTitle(error: OutsideCalendarError): StringResource =
    when (error) {
        OutsideCalendarError.AddressNotAllowed -> Res.string.calendar_outside_errors_address_not_allowed_title
        OutsideCalendarError.Unreachable -> Res.string.calendar_outside_errors_unreachable_title
        OutsideCalendarError.TimedOut -> Res.string.calendar_outside_errors_timed_out_title
        OutsideCalendarError.TooManyRedirects -> Res.string.calendar_outside_errors_too_many_redirects_title
        OutsideCalendarError.AccessDenied -> Res.string.calendar_outside_errors_access_denied_title
        OutsideCalendarError.NotFound -> Res.string.calendar_outside_errors_not_found_title
        OutsideCalendarError.UnexpectedAnswer -> Res.string.calendar_outside_errors_unexpected_answer_title
        OutsideCalendarError.FileTooLarge -> Res.string.calendar_outside_errors_file_too_large_title
        OutsideCalendarError.NotACalendar -> Res.string.calendar_outside_errors_not_acalendar_title
        OutsideCalendarError.TooManyEvents -> Res.string.calendar_outside_errors_too_many_events_title
        OutsideCalendarError.TooManyOccurrences -> Res.string.calendar_outside_errors_too_many_occurrences_title
        OutsideCalendarError.ReadingTimedOut -> Res.string.calendar_outside_errors_reading_timed_out_title
        OutsideCalendarError.ReadingFailed -> Res.string.calendar_outside_errors_reading_failed_title
        OutsideCalendarError.LinkUnreadable -> Res.string.calendar_outside_errors_link_unreadable_title
        OutsideCalendarError.Unknown -> Res.string.calendar_outside_errors_unknown_title
    }

private fun errorFix(error: OutsideCalendarError): StringResource =
    when (error) {
        OutsideCalendarError.AddressNotAllowed -> Res.string.calendar_outside_errors_address_not_allowed_fix
        OutsideCalendarError.Unreachable -> Res.string.calendar_outside_errors_unreachable_fix
        OutsideCalendarError.TimedOut -> Res.string.calendar_outside_errors_timed_out_fix
        OutsideCalendarError.TooManyRedirects -> Res.string.calendar_outside_errors_too_many_redirects_fix
        OutsideCalendarError.AccessDenied -> Res.string.calendar_outside_errors_access_denied_fix
        OutsideCalendarError.NotFound -> Res.string.calendar_outside_errors_not_found_fix
        OutsideCalendarError.UnexpectedAnswer -> Res.string.calendar_outside_errors_unexpected_answer_fix
        OutsideCalendarError.FileTooLarge -> Res.string.calendar_outside_errors_file_too_large_fix
        OutsideCalendarError.NotACalendar -> Res.string.calendar_outside_errors_not_acalendar_fix
        OutsideCalendarError.TooManyEvents -> Res.string.calendar_outside_errors_too_many_events_fix
        OutsideCalendarError.TooManyOccurrences -> Res.string.calendar_outside_errors_too_many_occurrences_fix
        OutsideCalendarError.ReadingTimedOut -> Res.string.calendar_outside_errors_reading_timed_out_fix
        OutsideCalendarError.ReadingFailed -> Res.string.calendar_outside_errors_reading_failed_fix
        OutsideCalendarError.LinkUnreadable -> Res.string.calendar_outside_errors_link_unreadable_fix
        OutsideCalendarError.Unknown -> Res.string.calendar_outside_errors_unknown_fix
    }

/** Whether a new link helps; the others pass, or are the server's or the calendar's own. */
internal val OutsideCalendarError.asksForLink: Boolean
    get() =
        when (this) {
            OutsideCalendarError.AddressNotAllowed,
            OutsideCalendarError.TooManyRedirects,
            OutsideCalendarError.AccessDenied,
            OutsideCalendarError.NotFound,
            OutsideCalendarError.FileTooLarge,
            OutsideCalendarError.NotACalendar,
            OutsideCalendarError.TooManyEvents,
            OutsideCalendarError.TooManyOccurrences,
            OutsideCalendarError.LinkUnreadable,
            -> true

            OutsideCalendarError.Unreachable,
            OutsideCalendarError.TimedOut,
            OutsideCalendarError.UnexpectedAnswer,
            OutsideCalendarError.ReadingTimedOut,
            OutsideCalendarError.ReadingFailed,
            OutsideCalendarError.Unknown,
            -> false
        }

/** What to do about [error]: where a new link helps, who may replace it when the member of [permissions] may not. */
@Composable
internal fun errorHelp(
    calendar: OutsideCalendar,
    error: OutsideCalendarError,
    permissions: CalendarPermissions,
): String {
    val owner = calendar.owner
    return when {
        !error.asksForLink || permissions.mayReplaceLink(calendar) -> stringResource(errorFix(error))
        owner.removed || owner.memberId == permissions.memberId -> stringResource(Res.string.calendar_outside_ask_parent)
        else -> stringResource(Res.string.calendar_outside_ask_owner, owner.displayName)
    }
}

/** The list's status once loaded: how many there are, and how many didn't update. */
@Composable
internal fun calendarsStatus(calendars: List<OutsideCalendar>): ScreenStatus {
    val failed = calendars.count { it.error != null }
    val count = pluralStringResource(Res.plurals.calendar_outside_count, calendars.size, calendars.size)
    return when {
        calendars.isEmpty() -> {
            ScreenStatus(stringResource(Res.string.calendar_outside_none_yet))
        }

        failed > 0 -> {
            ScreenStatus("$count · ${pluralStringResource(Res.plurals.calendar_outside_not_updated, failed, failed)}", StatusDot.Warning)
        }

        calendars.size >= OUTSIDE_CALENDARS_MAX -> {
            ScreenStatus(stringResource(Res.string.calendar_outside_most, count))
        }

        else -> {
            ScreenStatus(count)
        }
    }
}

/** [notice] in words, with times on the wall clock of [timeZone]. */
internal suspend fun noticeText(
    notice: OutsideCalendarsNotice,
    timeZone: TimeZone,
): String =
    when (notice) {
        is OutsideCalendarsNotice.Added -> getString(Res.string.calendar_outside_notices_added, notice.name)
        is OutsideCalendarsNotice.Saved -> getString(Res.string.calendar_outside_notices_saved, notice.name)
        is OutsideCalendarsNotice.Removed -> getString(Res.string.calendar_outside_notices_removed, notice.name)
        is OutsideCalendarsNotice.Shared -> getString(Res.string.calendar_outside_notices_shared, notice.name)
        is OutsideCalendarsNotice.NewLink -> getString(Res.string.calendar_outside_notices_new_link, notice.name)
        is OutsideCalendarsNotice.DidNotUpdate -> getString(Res.string.calendar_outside_notices_did_not_update, notice.name)
        is OutsideCalendarsNotice.TooOften -> tooOftenText(notice.retryAt, timeZone)
        OutsideCalendarsNotice.Gone -> getString(Res.string.calendar_outside_notices_gone)
        OutsideCalendarsNotice.Forbidden -> getString(Res.string.calendar_outside_refused_forbidden)
        OutsideCalendarsNotice.LinkNotAllowed -> getString(Res.string.calendar_outside_refused_link)
        OutsideCalendarsNotice.TooManyCalendars -> getString(Res.string.calendar_outside_refused_too_many_title)
        is OutsideCalendarsNotice.WriteFailed -> getString(writeFailedText(notice.cause))
    }

private suspend fun tooOftenText(
    retryAt: Instant?,
    timeZone: TimeZone,
): String =
    if (retryAt == null) {
        getString(Res.string.calendar_outside_refused_too_often_no_time)
    } else {
        getString(Res.string.calendar_outside_refused_too_often, clockText(wallClockIn(retryAt, timeZone).time))
    }

private fun writeFailedText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
