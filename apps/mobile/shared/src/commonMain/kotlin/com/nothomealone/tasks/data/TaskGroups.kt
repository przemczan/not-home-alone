package com.nothomealone.tasks.data

import com.nothomealone.time.weekEnd
import kotlinx.datetime.LocalDate

/** The groups the open tasks are shown in by their due date, in this order (design 9.1). */
enum class DueGroup {
    Overdue,
    Today,

    /** After today, up to the Sunday that ends today's week; weeks start on Monday, as in the calendar. */
    ThisWeek,
    Later,
    NoDueDate,
}

/** One group's tasks, in the order the server listed them. */
data class TaskGroup<T>(
    val group: DueGroup,
    val tasks: List<T>,
)

/** Which group a due date falls in on [today]: a day before it is overdue, whatever its time. */
fun dueGroupOf(
    dueDate: LocalDate?,
    today: LocalDate,
): DueGroup =
    when {
        dueDate == null -> DueGroup.NoDueDate
        dueDate < today -> DueGroup.Overdue
        dueDate == today -> DueGroup.Today
        dueDate <= weekEnd(today) -> DueGroup.ThisWeek
        else -> DueGroup.Later
    }

fun dueGroupOf(
    task: Task,
    today: LocalDate,
): DueGroup = dueGroupOf(task.dueDate, today)

/**
 * The tasks in their groups, each keeping the order the server listed them in; a group with no task is left out,
 * so the list shows no empty heading.
 */
fun <T> groupByDue(
    tasks: List<T>,
    today: LocalDate,
    dueDate: (T) -> LocalDate?,
): List<TaskGroup<T>> {
    val byGroup = tasks.groupBy { dueGroupOf(dueDate(it), today) }
    return DueGroup.entries.mapNotNull { group -> byGroup[group]?.let { TaskGroup(group, it) } }
}

fun groupByDue(
    tasks: List<Task>,
    today: LocalDate,
): List<TaskGroup<Task>> = groupByDue(tasks, today) { it.dueDate }
