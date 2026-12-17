package com.nothomealone.tasks.data

import kotlinx.datetime.LocalDate

/**
 * The tasks on the member's Today card: open, due on [today] or before it, and given to them or to Anyone,
 * overdue ones first, each group keeping the server's order (apps/web/src/surfaces/tasks/today-tasks.ts). A task
 * waiting for approval is left out, as the member already did their part; another member's task is theirs to see
 * to. Each kept task has its due date.
 */
fun dueTodayOrOverdue(
    tasks: List<Task>,
    memberId: String,
    today: LocalDate,
): List<Task> {
    val due =
        tasks.filter { task ->
            val dueDate = task.dueDate
            task.status == TaskStatus.Open &&
                dueDate != null &&
                dueDate <= today &&
                (task.assigneeId == memberId || task.assigneeId == null)
        }
    val (overdue, dueToday) = due.partition { dueGroupOf(it, today) == DueGroup.Overdue }
    return overdue + dueToday
}
