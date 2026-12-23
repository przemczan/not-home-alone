package com.nothomealone.tasks.ui.task

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_row_date_at
import com.nothomealone.resources.tasks_row_today
import com.nothomealone.resources.tasks_row_today_at
import com.nothomealone.tasks.data.Task
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** When something was done, in the family's [zone]: its time today, else its day too, "Mon 21 Dec, 19:10". */
@Composable
internal fun momentText(
    moment: Instant,
    zone: TimeZone,
    today: LocalDate,
): String {
    val local = moment.toLocalDateTime(zone)
    val time = clockText(local.time)
    return if (local.date == today) time else stringResource(Res.string.tasks_row_date_at, shortDayAndMonth(local.date, today), time)
}

/** When [task] is due, on the family's wall clock: "Today, 18:00", "Wed 23 Dec"; null for no due date. */
@Composable
internal fun dueMomentText(
    task: Task,
    today: LocalDate,
): String? {
    val date = task.dueDate ?: return null
    val time = task.dueTime?.let { clockText(it) }
    if (date == today) {
        return if (time == null) stringResource(Res.string.tasks_row_today) else stringResource(Res.string.tasks_row_today_at, time)
    }
    val day = shortDayAndMonth(date, today)
    return if (time == null) day else stringResource(Res.string.tasks_row_date_at, day, time)
}
