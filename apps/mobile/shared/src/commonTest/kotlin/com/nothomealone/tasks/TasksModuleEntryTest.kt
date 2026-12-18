package com.nothomealone.tasks

import com.nothomealone.links.AppLink
import com.nothomealone.links.LinkRouter
import com.nothomealone.links.LinkTarget
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TasksQueries
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.RewardsModuleEntry
import com.nothomealone.tasks.rewards.RewardsRoute
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

class TasksModuleEntryTest {
    /** Noon on Monday 21 December 2026 in Warsaw. */
    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T11:00:00Z")
        }

    private fun entry(repository: FakeTasksRepository = FakeTasksRepository()): TasksModuleEntry =
        TasksModuleEntry(repository, flowOf(taskViewer()), flowOf(TimeZone.of("Europe/Warsaw")), clock)

    private val views = setOf(TasksQueries.TASKS, TasksQueries.TASK)

    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "tasks.task-created" to views,
                "tasks.task-changed" to views,
                "tasks.task-done" to views,
                "tasks.task-undone" to views,
                "tasks.task-deleted" to views,
                "tasks.task-shown" to views,
                "tasks.task-status-changed" to views,
                "tasks.comment-added" to setOf(TasksQueries.COMMENTS),
                "tasks.comment-deleted" to setOf(TasksQueries.COMMENTS),
                LiveProtocol.MODULE_SWITCHED to setOf(TasksQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(TasksQueries.ROOT),
            )

        assertEquals(table, entry().invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = entry().liveEvents

        assertEquals(9, events.size)
        assertTrue(events.all { it.startsWith("tasks.") })
    }

    @Test
    fun aTaskLinkOpensItsSheetOverTheList() {
        assertEquals(TaskRoute("t1"), route("/tasks/t1"))
    }

    @Test
    fun anyOtherTasksPageOpensTheList() {
        assertNull(route("/tasks"))
        assertNull(route("/tasks/t1/comments"))
        // The web's new task page: New task opens the form from the list.
        assertNull(route("/tasks/new"))
    }

    @Test
    fun theOldPointsAndRewardsPagesLeadToRewardsAsOnTheWeb() {
        val router = LinkRouter(listOf(entry(), RewardsModuleEntry()))
        val on = setOf(ModuleKeys.TASKS, ModuleKeys.REWARDS)

        assertEquals("/rewards/points", entry().movedTo(link("/tasks/points")))
        assertEquals("/rewards", entry().movedTo(link("/tasks/rewards")))
        assertNull(entry().movedTo(link("/tasks/t1")))
        assertEquals(LinkTarget.Screen(PointsHistoryRoute(), ModuleKeys.REWARDS), router.route("/tasks/points", on))
        assertEquals(LinkTarget.Screen(RewardsRoute, ModuleKeys.REWARDS), router.route("/tasks/rewards", on))
        // Rewards switched off says so, whatever Tasks is.
        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.REWARDS), router.route("/tasks/points", setOf(ModuleKeys.TASKS)))
    }

    @Test
    fun moreCountsTheMembersTasksDueTodayOrOverdueAnyonesIncluded() =
        runTest {
            val today = LocalDate(2026, 12, 21)
            val repository =
                FakeTasksRepository(
                    listOf(
                        task(id = "today", dueDate = today),
                        task(id = "overdue", dueDate = LocalDate(2026, 12, 18)),
                        task(id = "anyone", assigneeId = null, dueDate = today),
                        task(id = "olas", assigneeId = OTHER, dueDate = today),
                        task(id = "tomorrow", dueDate = LocalDate(2026, 12, 22)),
                        task(id = "done", dueDate = today, status = TaskStatus.Done),
                    ),
                )

            assertEquals(3, entry(repository).unreadCount.first())
        }

    private fun route(path: String): Any? = entry().routeForLink(link(path))

    private fun link(path: String): AppLink = assertNotNull(AppLink.parse(path))
}
