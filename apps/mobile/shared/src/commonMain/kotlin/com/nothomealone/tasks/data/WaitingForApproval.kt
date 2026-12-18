package com.nothomealone.tasks.data

/**
 * The tasks of [tasks], the All view as listed, that wait for a Parent's approval, in their order: what a
 * Parent's "Waiting for approval" filter shows (design 9.4), worked out on the phone as the web does, as the
 * server has no view of its own for them.
 */
fun waitingForApproval(tasks: List<Task>): List<Task> = tasks.filter { it.status == TaskStatus.WaitingForApproval }

/** How many of [tasks] wait for a Parent's approval, as the filter's chip counts them. */
fun waitingCount(tasks: List<Task>): Int = tasks.count { it.status == TaskStatus.WaitingForApproval }
