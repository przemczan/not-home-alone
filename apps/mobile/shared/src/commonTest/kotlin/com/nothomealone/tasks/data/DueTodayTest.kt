package com.nothomealone.tasks.data

import com.nothomealone.tasks.ME
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.task
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

/** apps/web/src/surfaces/tasks/today-tasks.test.ts. */
class DueTodayTest {
    private val today = LocalDate(2026, 12, 15)
    private val tomorrow = LocalDate(2026, 12, 16)

    private fun due(id: String) = task(id, dueDate = today)

    @Test
    fun keepsTheMembersOwnTasksAndAnyones() {
        val tasks = listOf(due("own"), due("anyone").copy(assigneeId = null))

        assertEquals(listOf("own", "anyone"), ids(dueTodayOrOverdue(tasks, ME, today)))
    }

    @Test
    fun leavesOutAnotherMembersWaitingAndDoneTasksThoseWithNoDateAndThoseToCome() {
        val tasks =
            listOf(
                due("other").copy(assigneeId = OTHER),
                due("waiting").copy(status = TaskStatus.WaitingForApproval),
                due("done").copy(status = TaskStatus.Done),
                task("no-date", dueDate = null),
                task("tomorrow", dueDate = tomorrow),
            )

        assertEquals(emptyList(), dueTodayOrOverdue(tasks, ME, today))
    }

    @Test
    fun putsTheOverdueTasksBeforeTodaysEachKeepingTheServersOrder() {
        val tasks =
            listOf(
                due("today-a"),
                task("overdue-a", dueDate = LocalDate(2026, 12, 14)),
                due("today-b").copy(assigneeId = null),
                task("overdue-b", dueDate = LocalDate(2026, 11, 30)),
            )

        assertEquals(listOf("overdue-a", "overdue-b", "today-a", "today-b"), ids(dueTodayOrOverdue(tasks, ME, today)))
    }

    @Test
    fun movesWithTheDay() {
        val tasks = listOf(due("today"), task("tomorrow", dueDate = tomorrow))

        assertEquals(listOf("today"), ids(dueTodayOrOverdue(tasks, ME, today)))
        assertEquals(listOf("today", "tomorrow"), ids(dueTodayOrOverdue(tasks, ME, tomorrow)))
    }

    private fun ids(tasks: List<Task>): List<String> = tasks.map { it.id }
}
