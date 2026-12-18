package com.nothomealone.tasks.ui

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.resources.tasks_categories_cleaning
import com.nothomealone.resources.tasks_categories_cooking
import com.nothomealone.resources.tasks_categories_homework
import com.nothomealone.resources.tasks_categories_other
import com.nothomealone.resources.tasks_categories_outdoor
import com.nothomealone.resources.tasks_categories_pet_care
import com.nothomealone.resources.tasks_categories_self_care
import com.nothomealone.resources.tasks_categories_shopping
import com.nothomealone.resources.tasks_list_groups_no_date
import com.nothomealone.resources.tasks_list_groups_overdue
import com.nothomealone.resources.tasks_list_groups_today
import com.nothomealone.resources.tasks_list_mobile_later
import com.nothomealone.resources.tasks_list_mobile_this_week
import com.nothomealone.resources.tasks_row_date_at
import com.nothomealone.resources.tasks_row_today
import com.nothomealone.resources.tasks_task_action_failed
import com.nothomealone.resources.tasks_task_due
import com.nothomealone.resources.tasks_task_due_at
import com.nothomealone.resources.tasks_task_forbidden
import com.nothomealone.resources.tasks_task_mobile_priorities_high
import com.nothomealone.resources.tasks_task_mobile_priorities_low
import com.nothomealone.resources.tasks_task_mobile_priorities_medium
import com.nothomealone.resources.tasks_task_state_changed
import com.nothomealone.resources.tasks_today_due_today
import com.nothomealone.resources.tasks_today_due_today_at
import com.nothomealone.resources.tasks_today_overdue
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.dueGroupOf
import com.nothomealone.text.ResourceText
import com.nothomealone.text.dateText
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.clockText
import io.ktor.http.HttpStatusCode
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource

/*
 * The tasks' words, as the web's task-parts.tsx puts them together. A task's due date and time are the family's
 * wall clock, so they are read as they are, never moved between time zones.
 */

/** When a task is due, as a line shows it, and whether it is late. */
data class DueLine(
    val text: ResourceText,
    val overdue: Boolean,
)

/** A day short, "13 Dec", with its year when it isn't [today]'s. */
fun shortDayText(
    date: LocalDate,
    today: LocalDate,
): ResourceText =
    if (date.year == today.year) {
        ResourceText.Single(
            Res.string.mobile_dates_day_month,
            listOf(ResourceText.Plain(date.day.toString()), ResourceText.Single(shortMonthName(date.month))),
        )
    } else {
        dateText(date)
    }

/**
 * When a row's task is due (design 9.1): under Today its time alone, or "Today"; otherwise "Due 13 Dec", with
 * " at 18:00" when it has a time. It is overdue, in the danger colour, until it is done. Null for no due date.
 */
fun rowDue(
    task: Task,
    today: LocalDate,
): DueLine? {
    val dueDate = task.dueDate ?: return null
    val time = task.dueTime?.let { ResourceText.Plain(clockText(it)) }
    val group = dueGroupOf(dueDate, today)
    if (group == DueGroup.Today) return DueLine(time ?: ResourceText.Single(Res.string.tasks_row_today), overdue = false)
    val day = shortDayText(dueDate, today)
    val text =
        if (time == null) {
            ResourceText.Single(Res.string.tasks_task_due, listOf(day))
        } else {
            ResourceText.Single(Res.string.tasks_task_due_at, listOf(day, time))
        }
    return DueLine(text, overdue = group == DueGroup.Overdue && task.status != TaskStatus.Done)
}

/** When a task on Today's card is due, as the web's card says it: "Overdue · 13 Dec", "Today · 18:00" or "Today". */
fun todayCardDue(
    task: Task,
    today: LocalDate,
): DueLine {
    val dueDate = task.dueDate ?: today
    if (dueGroupOf(dueDate, today) == DueGroup.Overdue) {
        return DueLine(ResourceText.Single(Res.string.tasks_today_overdue, listOf(shortDayText(dueDate, today))), overdue = true)
    }
    val text =
        task.dueTime?.let { ResourceText.Single(Res.string.tasks_today_due_today_at, listOf(ResourceText.Plain(clockText(it)))) }
            ?: ResourceText.Single(Res.string.tasks_today_due_today)
    return DueLine(text, overdue = false)
}

/** The sheet's due date and time (design 9.2), "21 Dec 2026, 18:00"; null for no due date. */
fun dueDetailText(task: Task): ResourceText? {
    val dueDate = task.dueDate ?: return null
    val date = dateText(dueDate)
    val time = task.dueTime ?: return date
    return ResourceText.Single(Res.string.tasks_row_date_at, listOf(date, ResourceText.Plain(clockText(time))))
}

/** When a task is due, as the web's dueText says it: "Due 24 Dec 2026", or "Due 24 Dec 2026 at 18:00"; null for none. */
fun dueText(task: Task): ResourceText? {
    val dueDate = task.dueDate ?: return null
    val date = dateText(dueDate)
    val time = task.dueTime ?: return ResourceText.Single(Res.string.tasks_task_due, listOf(date))
    return ResourceText.Single(Res.string.tasks_task_due_at, listOf(date, ResourceText.Plain(clockText(time))))
}

/** When [task] was marked done, in the family's [zone], as a waiting task's card says it: "14 Dec, 18:20". */
fun doneAtText(
    task: Task,
    zone: TimeZone,
    today: LocalDate,
): ResourceText? {
    val doneAt = task.doneAt?.toLocalDateTime(zone) ?: return null
    return ResourceText.Single(
        Res.string.tasks_row_date_at,
        listOf(shortDayText(doneAt.date, today), ResourceText.Plain(clockText(doneAt.time))),
    )
}

/** An open group's heading in the list (design 9.1). */
fun dueGroupTitle(group: DueGroup): StringResource =
    when (group) {
        DueGroup.Overdue -> Res.string.tasks_list_groups_overdue
        DueGroup.Today -> Res.string.tasks_list_groups_today
        DueGroup.ThisWeek -> Res.string.tasks_list_mobile_this_week
        DueGroup.Later -> Res.string.tasks_list_mobile_later
        DueGroup.NoDueDate -> Res.string.tasks_list_groups_no_date
    }

fun categoryName(category: TaskCategory): StringResource =
    when (category) {
        TaskCategory.Homework -> Res.string.tasks_categories_homework
        TaskCategory.Cleaning -> Res.string.tasks_categories_cleaning
        TaskCategory.Cooking -> Res.string.tasks_categories_cooking
        TaskCategory.Outdoor -> Res.string.tasks_categories_outdoor
        TaskCategory.PetCare -> Res.string.tasks_categories_pet_care
        TaskCategory.SelfCare -> Res.string.tasks_categories_self_care
        TaskCategory.Shopping -> Res.string.tasks_categories_shopping
        TaskCategory.Other -> Res.string.tasks_categories_other
    }

/** The sheet's priority badge, "Medium priority". */
fun priorityName(priority: TaskPriority): StringResource =
    when (priority) {
        TaskPriority.Low -> Res.string.tasks_task_mobile_priorities_low
        TaskPriority.Medium -> Res.string.tasks_task_mobile_priorities_medium
        TaskPriority.High -> Res.string.tasks_task_mobile_priorities_high
    }

/**
 * Why a task's action failed, as the web's actionErrorText reads it: the task changed meanwhile, only a Parent
 * may, "That didn't work", or the server is out of reach.
 */
fun actionErrorText(cause: Exception): StringResource {
    val problem = (cause as? ApiProblemException)?.problem ?: return Res.string.common_server_unreachable
    return when {
        problem.type == TASK_STATE_CHANGED_PROBLEM -> Res.string.tasks_task_state_changed
        problem.type == FORBIDDEN_PROBLEM || problem.status == HttpStatusCode.Forbidden.value -> Res.string.tasks_task_forbidden
        else -> Res.string.tasks_task_action_failed
    }
}

/** Whether the server said the task changed meanwhile, as when another Parent approved or sent it back first. */
internal fun Exception.isStateChanged(): Boolean = (this as? ApiProblemException)?.problem?.type == TASK_STATE_CHANGED_PROBLEM

/** packages/contracts/src/problem.ts. */
private const val TASK_STATE_CHANGED_PROBLEM = "/problems/task-state-changed"
private const val FORBIDDEN_PROBLEM = "/problems/forbidden"
