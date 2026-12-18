package com.nothomealone.tasks.data

import com.nothomealone.tasks.task
import kotlin.test.Test
import kotlin.test.assertEquals

class WaitingForApprovalTest {
    private val tasks =
        listOf(
            task(id = "open"),
            task(id = "room", status = TaskStatus.WaitingForApproval, points = 10),
            task(id = "done", status = TaskStatus.Done),
            task(id = "dishes", status = TaskStatus.WaitingForApproval, points = 0),
        )

    @Test
    fun theFilterKeepsTheWaitingTasksInTheirOrder() {
        assertEquals(listOf("room", "dishes"), waitingForApproval(tasks).map { it.id })
    }

    @Test
    fun theCountIsHowManyWaitWithOrWithoutPoints() {
        assertEquals(2, waitingCount(tasks))
        assertEquals(0, waitingCount(listOf(task())))
        assertEquals(0, waitingCount(emptyList()))
    }
}
