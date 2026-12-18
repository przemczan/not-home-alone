package com.nothomealone.tasks

import com.nothomealone.auth.MemberRole
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.SentBack
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.time.Instant

/** The signed-in member of the tasks' tests, Anna. */
const val ME: String = "m1"

/** Another member of the family, Ola. */
const val OTHER: String = "m2"

/** When [task]s are made by default. */
val TASK_CREATED_AT: Instant = Instant.parse("2026-12-01T10:00:00Z")

/**
 * A shared open task Ola made and gave to Anna ([ME]), due 2026-12-21 with no time, no points, checklist or
 * repeat; a done one ([status] [TaskStatus.Done]) is marked done by Anna on its due day unless told otherwise.
 */
@Suppress("LongParameterList")
fun task(
    id: String = "t1",
    title: String = "Take the bins out",
    description: String = "",
    category: TaskCategory = TaskCategory.Other,
    priority: TaskPriority = TaskPriority.Medium,
    assigneeId: String? = ME,
    private: Boolean = false,
    ownerId: String = OTHER,
    dueDate: LocalDate? = LocalDate(2026, 12, 21),
    dueTime: LocalTime? = null,
    points: Int = 0,
    status: TaskStatus = TaskStatus.Open,
    doneBy: String? = if (status == TaskStatus.Open) null else ME,
    doneAt: Instant? = if (status == TaskStatus.Open) null else Instant.parse("2026-12-21T17:00:00Z"),
    pointsAdded: Int = 0,
    sentBack: SentBack? = null,
    checklist: List<ChecklistStep> = emptyList(),
    repeat: Repeat? = null,
    seriesId: String? = if (repeat == null) null else "series-$id",
    createdAt: Instant = TASK_CREATED_AT,
): Task =
    Task(
        id = id,
        title = title,
        description = description,
        category = category,
        priority = priority,
        assigneeId = assigneeId,
        private = private,
        ownerId = ownerId,
        dueDate = dueDate,
        dueTime = dueTime?.takeIf { dueDate != null },
        points = points,
        status = status,
        doneBy = doneBy,
        doneAt = doneAt,
        pointsMemberId = if (pointsAdded > 0) doneBy else null,
        pointsAdded = pointsAdded,
        approvedBy = null,
        approvedAt = null,
        sentBack = sentBack,
        createdAt = createdAt,
        checklist = checklist,
        repeat = repeat,
        seriesId = seriesId,
    )

/** Anna ([ME]) as a Child who may view tasks, with Rewards off, unless told otherwise. */
fun taskViewer(
    memberId: String? = ME,
    role: MemberRole? = MemberRole.Child,
    isAdmin: Boolean = false,
    permission: ModulePermission? = ModulePermission.View,
    rewardsOn: Boolean = false,
): TaskViewer = TaskViewer(memberId, role, isAdmin, permission, rewardsOn)
