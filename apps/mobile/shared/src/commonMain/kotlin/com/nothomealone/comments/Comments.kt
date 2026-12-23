package com.nothomealone.comments

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_comments_errors_delete_failed
import com.nothomealone.resources.common_comments_errors_forbidden
import com.nothomealone.resources.common_comments_errors_invalid
import com.nothomealone.resources.common_comments_errors_send_failed
import com.nothomealone.resources.common_comments_errors_unknown_mention
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.resources.mobile_dates_with_time
import com.nothomealone.states.clockTime
import com.nothomealone.text.ResourceText
import com.nothomealone.text.dateText
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import kotlin.time.Instant

/** The test tag of the row of the comment [commentId] in [commentsPanel]. */
fun commentRowTag(commentId: String): String = "comment-$commentId"

/** Shows each of [viewModel]'s notices on [snackbar], in the web's words. */
@Composable
fun CommentsNotices(
    viewModel: CommentsViewModel,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    CommentsNotice.Invalid -> getString(Res.string.common_comments_errors_invalid, COMMENT_BODY_MAX_LENGTH.toString())
                    CommentsNotice.UnknownMention -> getString(Res.string.common_comments_errors_unknown_mention)
                    CommentsNotice.SendFailed -> getString(Res.string.common_comments_errors_send_failed)
                    CommentsNotice.Forbidden -> getString(Res.string.common_comments_errors_forbidden)
                    CommentsNotice.DeleteFailed -> getString(Res.string.common_comments_errors_delete_failed)
                    CommentsNotice.Unreachable -> getString(Res.string.common_server_unreachable)
                }
            snackbar.show(text)
        }
    }
}

/**
 * When a comment was written, as short as it reads, as the web's: the time alone today, the day and time this
 * year, the whole date and time before.
 */
internal fun commentTime(
    at: Instant,
    now: Instant,
    timeZone: TimeZone,
): ResourceText {
    val date = at.toLocalDateTime(timeZone).date
    val today = now.toLocalDateTime(timeZone).date
    val time = ResourceText.Plain(clockTime(at, timeZone))
    if (date == today) return time
    val day =
        if (date.year == today.year) {
            ResourceText.Single(
                Res.string.mobile_dates_day_month,
                listOf(ResourceText.Plain(date.day.toString()), ResourceText.Single(shortMonthName(date.month))),
            )
        } else {
            dateText(date)
        }
    return ResourceText.Single(Res.string.mobile_dates_with_time, listOf(day, time))
}
