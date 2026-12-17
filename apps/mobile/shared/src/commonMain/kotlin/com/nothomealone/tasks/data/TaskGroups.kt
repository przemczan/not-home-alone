package com.nothomealone.tasks.data

import kotlinx.datetime.DatePeriod
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.IllegalTimeZoneException
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Instant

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

/**
 * Today in the family's [timeZone], an IANA name, or the device's when it is null or unknown: a task's due date
 * is the family's wall clock (docs/tasks/spec.md), so a member away from home still sees the family's today.
 */
fun todayIn(
    timeZone: String?,
    now: Instant,
): LocalDate = now.toLocalDateTime(familyTimeZoneOf(timeZone)).date

/** The family's [timeZone], an IANA name, or the device's when it is null or unknown. */
fun familyTimeZoneOf(timeZone: String?): TimeZone =
    timeZone?.let {
        try {
            TimeZone.of(it)
        } catch (unknown: IllegalTimeZoneException) {
            null
        }
    } ?: TimeZone.currentSystemDefault()

/** Which group a due date falls in on [today]: a day before it is overdue, whatever its time. */
fun dueGroupOf(
    dueDate: LocalDate?,
    today: LocalDate,
): DueGroup =
    when {
        dueDate == null -> DueGroup.NoDueDate
        dueDate < today -> DueGroup.Overdue
        dueDate == today -> DueGroup.Today
        dueDate <= endOfWeek(today) -> DueGroup.ThisWeek
        else -> DueGroup.Later
    }

fun dueGroupOf(
    task: Task,
    today: LocalDate,
): DueGroup = dueGroupOf(task.dueDate, today)

/** The Sunday of [day]'s week, which starts on Monday. */
private fun endOfWeek(day: LocalDate): LocalDate = day.plus(DatePeriod(days = DayOfWeek.SUNDAY.isoDayNumber - day.dayOfWeek.isoDayNumber))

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
