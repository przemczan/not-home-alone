package com.nothomealone.tasks.data

import com.nothomealone.data.api.FieldChange
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.repeat.Repeat
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.time.Instant

/*
 * Tasks as the app works with them (packages/contracts/src/tasks/routes.ts), mapped from the generated API
 * models in TaskMapping.kt. A task's due date and time are the family's wall clock (docs/tasks/spec.md).
 */

/** The views of the Tasks screen. */
enum class TaskView(
    val apiValue: String,
) {
    Mine("mine"),
    All("all"),
    Completed("completed"),
}

/** A task's category, from the server's fixed list (tasks 0009); [Other] when not chosen. */
enum class TaskCategory(
    val apiValue: String,
) {
    Homework("homework"),
    Cleaning("cleaning"),
    Cooking("cooking"),
    Outdoor("outdoor"),
    PetCare("pet-care"),
    SelfCare("self-care"),
    Shopping("shopping"),
    Other("other"),
    ;

    companion object {
        fun of(apiValue: String): TaskCategory = entries.firstOrNull { it.apiValue == apiValue } ?: Other
    }
}

enum class TaskPriority(
    val apiValue: String,
) {
    Low("low"),
    Medium("medium"),
    High("high"),
    ;

    companion object {
        fun of(apiValue: String): TaskPriority = entries.firstOrNull { it.apiValue == apiValue } ?: Medium
    }
}

enum class TaskStatus(
    val apiValue: String,
) {
    Open("open"),
    WaitingForApproval("waiting-for-approval"),
    Done("done"),
    ;

    companion object {
        fun of(apiValue: String): TaskStatus = entries.firstOrNull { it.apiValue == apiValue } ?: Open
    }
}

/** A step of a task's checklist; its [id] keeps its tick when the checklist is edited. */
data class ChecklistStep(
    val id: String,
    val text: String,
    val ticked: Boolean,
)

/** The last time a Parent sent the task back, open again, and why. */
data class SentBack(
    val at: Instant,
    val reason: String,
)

/** A task, as `GET /api/v1/tasks/{taskId}` answers it. */
data class Task(
    val id: String,
    val title: String,
    /** Empty for none. */
    val description: String,
    val category: TaskCategory,
    val priority: TaskPriority,
    /** The member it is given to; null for Anyone. A private task is given to its owner. */
    val assigneeId: String?,
    val private: Boolean,
    val ownerId: String,
    val dueDate: LocalDate?,
    /** Only with a [dueDate]. */
    val dueTime: LocalTime?,
    val points: Int,
    val status: TaskStatus,
    /** Who marked it done; null while it is open. */
    val doneBy: String?,
    val doneAt: Instant?,
    val pointsMemberId: String?,
    /** The points it added that no undo took back; above 0, only a Parent undoes it (tasks 0003). */
    val pointsAdded: Int,
    val approvedBy: String?,
    val approvedAt: Instant?,
    val sentBack: SentBack?,
    val createdAt: Instant,
    val checklist: List<ChecklistStep>,
    /** How the task's series repeats; null for a task that doesn't. */
    val repeat: Repeat?,
    val seriesId: String?,
    val madeThrough: MadeThrough = MadeThrough.Directly,
)

/** A view's tasks: every open one, or Completed's pages loaded so far, newest done first. */
data class TaskList(
    val tasks: List<Task>,
    /** Whether Completed has another page to load; always false for the open views. */
    val hasMore: Boolean,
)

/** A member a task may be given to. */
data class TaskAssignee(
    val memberId: String,
    val displayName: String,
)

/** What the form sends to make a task. [points] is left out, as the server's 0, unless a Parent sets them. */
data class NewTask(
    val title: String,
    val description: String,
    val category: TaskCategory,
    val priority: TaskPriority,
    /** Null for Anyone; left as null for a private task, which the server gives to its owner. */
    val assigneeId: String?,
    val private: Boolean,
    val dueDate: LocalDate?,
    val dueTime: LocalTime?,
    /** The checklist's steps' texts, in order. */
    val checklist: List<String>,
    val repeat: Repeat?,
    val points: Int? = null,
)

/**
 * What the form changes in a task; a field left null stays as it is, so a field the member didn't touch, such as
 * points a Parent set, is never sent. A field the server also clears is a [FieldChange].
 */
data class TaskChanges(
    val title: String? = null,
    val description: String? = null,
    val category: TaskCategory? = null,
    val priority: TaskPriority? = null,
    /** To a member, or to Anyone when its value is null. */
    val assigneeId: FieldChange<String>? = null,
    val dueDate: FieldChange<LocalDate>? = null,
    val dueTime: FieldChange<LocalTime>? = null,
    /** The whole checklist as it is to be. */
    val checklist: List<ChecklistStepChange>? = null,
    val repeat: FieldChange<Repeat>? = null,
    val points: Int? = null,
) {
    val isEmpty: Boolean get() = this == TaskChanges()
}

/** A step of the checklist as it is to be: a kept one by its [id], which keeps its tick, or a new one with none. */
data class ChecklistStepChange(
    val id: String?,
    val text: String,
)

/** Which copies of a repeating task a delete takes. */
enum class DeleteScope(
    val apiValue: String,
) {
    /** This copy alone, the default. */
    This("this"),

    /** Every open copy and the repeat; the done copies stay. */
    Series("series"),
}

/** What became of the next copy marking a repeating task done made, once it is undone. */
enum class NextTaskOutcome(
    val apiValue: String,
) {
    /** Nobody had changed it, so it is gone. */
    Removed("removed"),

    /** Someone had changed it, so it stays. */
    Kept("kept"),

    /** There was none. */
    None("none"),
    ;

    companion object {
        fun of(apiValue: String): NextTaskOutcome = entries.firstOrNull { it.apiValue == apiValue } ?: None
    }
}

/** A task marked done, and the next copy of its series it made, or null for none. */
data class MarkedDone(
    val task: Task,
    val nextTaskId: String?,
)

/** A task opened again, and what became of the next copy it had made. */
data class UndoneDone(
    val task: Task,
    val nextTask: NextTaskOutcome,
)

/**
 * The member's one reminder setting for the tasks given to them (tasks 0012): a task with only a due date reminds
 * at [dayTime] on its due day, a timed one [minutesBefore] its due moment.
 */
data class TaskReminderSetting(
    val dayTime: LocalTime,
    /** One of [REMINDER_MINUTES_BEFORE_CHOICES]. */
    val minutesBefore: Int,
)

/** The form errors the server answers by code, each shown on its field. */
enum class TaskFormError(
    val code: String,
) {
    /** The member it is given to may not see tasks, or was removed; or the task is private. */
    AssigneeNotAllowed("assignee-not-allowed"),

    /** Points were set while the family's Rewards module is off. */
    PointsNeedRewards("points-need-rewards"),
    ;

    companion object {
        fun of(code: String?): TaskFormError? = entries.firstOrNull { it.code == code }
    }
}

/** packages/contracts/src/tasks/routes.ts: the limits the form keeps to. */
const val TASK_TITLE_MAX_LENGTH = 120
const val TASK_DESCRIPTION_MAX_LENGTH = 2000
const val CHECKLIST_STEP_MAX_LENGTH = 200
const val CHECKLIST_MAX_STEPS = 50
const val COMPLETED_PAGE_SIZE = 30
const val TASK_POINTS_MAX = 100
const val SENT_BACK_REASON_MAX_LENGTH = 200

/** How long before a timed task's due moment its reminder fires, in minutes (tasks 0012). */
val REMINDER_MINUTES_BEFORE_CHOICES: List<Int> = listOf(0, 5, 10, 15, 30, 60, 120, 180, 1440)

/** The setting a member who never changed it has: 08:00 on the due day, and 1 hour before. */
val DEFAULT_TASK_REMINDER_SETTING: TaskReminderSetting = TaskReminderSetting(dayTime = LocalTime(8, 0), minutesBefore = 60)
