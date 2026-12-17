package com.nothomealone.tasks.data

import com.nothomealone.tasks.task
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class TaskGroupsTest {
    // A Wednesday: its week ends on Sunday 2026-12-20.
    private val today = LocalDate(2026, 12, 16)

    @Test
    fun theTasksFallInTheFiveGroupsInTheirOrder() {
        val tasks =
            listOf(
                task("later", dueDate = LocalDate(2026, 12, 21)),
                task("none", dueDate = null),
                task("sunday", dueDate = LocalDate(2026, 12, 20)),
                task("today", dueDate = today),
                task("tomorrow", dueDate = LocalDate(2026, 12, 17)),
                task("yesterday", dueDate = LocalDate(2026, 12, 15)),
            )

        assertEquals(
            listOf(
                DueGroup.Overdue to listOf("yesterday"),
                DueGroup.Today to listOf("today"),
                DueGroup.ThisWeek to listOf("sunday", "tomorrow"),
                DueGroup.Later to listOf("later"),
                DueGroup.NoDueDate to listOf("none"),
            ),
            groupByDue(tasks, today).map { group -> group.group to group.tasks.map { it.id } },
        )
    }

    @Test
    fun anEmptyGroupIsLeftOut() {
        val groups = groupByDue(listOf(task("today", dueDate = today), task("none", dueDate = null)), today)

        assertEquals(listOf(DueGroup.Today, DueGroup.NoDueDate), groups.map { it.group })
    }

    @Test
    fun aDayBeforeTodayIsOverdueWhateverItsTime() {
        assertEquals(DueGroup.Overdue, dueGroupOf(LocalDate(2025, 1, 1), today))
    }

    @Test
    fun onSundayThisWeekIsOverAndMondayIsLater() {
        val sunday = LocalDate(2026, 12, 20)

        assertEquals(DueGroup.Later, dueGroupOf(LocalDate(2026, 12, 21), sunday))
        assertEquals(DueGroup.ThisWeek, dueGroupOf(LocalDate(2026, 12, 27), LocalDate(2026, 12, 21)))
        assertEquals(DueGroup.Later, dueGroupOf(LocalDate(2026, 12, 28), LocalDate(2026, 12, 21)))
    }

    @Test
    fun todayIsTheFamilysDay() {
        val lateEvening = Instant.parse("2026-12-16T23:30:00Z")

        // Warsaw is an hour ahead, so its family is already on Thursday.
        assertEquals(LocalDate(2026, 12, 17), todayIn("Europe/Warsaw", lateEvening))
        assertEquals(LocalDate(2026, 12, 16), todayIn("UTC", lateEvening))
        assertEquals(LocalDate(2026, 12, 16), todayIn("America/New_York", Instant.parse("2026-12-17T03:00:00Z")))
    }
}
