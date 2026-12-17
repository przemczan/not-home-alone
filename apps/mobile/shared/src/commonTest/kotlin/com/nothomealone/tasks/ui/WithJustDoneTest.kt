package com.nothomealone.tasks.ui

import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.task
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

/** A task ticked here stays in its list, done, while its snackbar shows (design 11.11). */
class WithJustDoneTest {
    private val monday = task(id = "monday", dueDate = LocalDate(2026, 12, 21))
    private val tuesdayHigh = task(id = "tuesday-high", dueDate = LocalDate(2026, 12, 22), priority = TaskPriority.High)
    private val tuesday = task(id = "tuesday", dueDate = LocalDate(2026, 12, 22))
    private val none = task(id = "none", dueDate = null)

    @Test
    fun aTaskStillListedShowsDoneInItsPlace() {
        val done = tuesday.copy(status = TaskStatus.Done)

        val shown = withJustDone(listOf(monday, tuesday, none), mapOf(done.id to done))

        assertEquals(listOf(monday, done, none), shown)
    }

    @Test
    fun aTaskTheListDroppedGoesBackWhereTheServersOrderPutsIt() {
        val done = tuesday.copy(status = TaskStatus.Done)

        val shown = withJustDone(listOf(monday, tuesdayHigh, none), mapOf(done.id to done))

        // By due date, then a high priority before a medium one; no due date last.
        assertEquals(listOf("monday", "tuesday-high", "tuesday", "none"), shown.map { it.id })
    }

    @Test
    fun aTaskNotTheViewsStaysOut() {
        val olas = tuesday.copy(assigneeId = OTHER, status = TaskStatus.Done)

        val shown = withJustDone(listOf(monday), mapOf(olas.id to olas)) { it.assigneeId != OTHER }

        assertEquals(listOf(monday), shown)
    }
}
