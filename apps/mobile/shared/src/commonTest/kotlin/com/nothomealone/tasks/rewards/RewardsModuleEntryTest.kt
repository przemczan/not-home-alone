package com.nothomealone.tasks.rewards

import com.nothomealone.live.InvalidatesOnLiveEvents
import com.nothomealone.live.LiveProtocol
import com.nothomealone.resources.Res
import com.nothomealone.resources.rewards_name
import com.nothomealone.tasks.rewards.data.RewardsQueries
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class RewardsModuleEntryTest {
    private val entry = RewardsModuleEntry()

    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val points = setOf(RewardsQueries.TOTALS, RewardsQueries.HISTORY)
        val table =
            mapOf(
                "rewards.points-changed" to points,
                "rewards.reward-changed" to setOf(RewardsQueries.REWARDS),
                // A turn-down gives the points back.
                "rewards.purchase-changed" to points + RewardsQueries.PURCHASES,
                // Approving a task adds its points.
                "tasks.task-status-changed" to points,
                LiveProtocol.MODULE_SWITCHED to setOf(RewardsQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(RewardsQueries.ROOT),
            )

        assertEquals(table, entry.invalidations)
        assertEquals(
            setOf("rewards.points-changed", "rewards.reward-changed", "rewards.purchase-changed", "tasks.task-status-changed"),
            entry.liveEvents,
        )
    }

    @Test
    fun anApprovalLoadsTheTasksAndThePointsAgainAsTheShellJoinsThem() {
        val joined = LiveProtocol.invalidations(listOf(entry, TasksModuleEntryStub))

        assertEquals(setOf("tasks/list", RewardsQueries.TOTALS, RewardsQueries.HISTORY), joined.getValue("tasks.task-status-changed"))
    }

    @Test
    fun itHasNoTabAndIsNamedRewards() {
        assertNull(entry.tab)
        assertEquals(RewardsRoute, entry.rootRoute)
        assertEquals("/rewards", entry.webPath)
        assertEquals(Res.string.rewards_name, entry.name)
    }

    /** What Tasks' own entry maps the status change to, without its Koin-built dependencies. */
    private object TasksModuleEntryStub : InvalidatesOnLiveEvents {
        override val invalidations: Map<String, Set<String>> = mapOf("tasks.task-status-changed" to setOf("tasks/list"))
    }
}
