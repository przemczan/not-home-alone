package com.nothomealone.tasks.ui.form

import com.nothomealone.data.api.FieldChange
import com.nothomealone.repeat.Repeat
import com.nothomealone.tasks.data.CHECKLIST_MAX_STEPS
import com.nothomealone.tasks.data.CHECKLIST_STEP_MAX_LENGTH
import com.nothomealone.tasks.data.ChecklistStepChange
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.TASK_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_POINTS_MAX
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskChanges
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TasksRepository
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime

/*
 * The task form's rules, as the web's task-form.tsx: a new task's defaults, a task as the form holds
 * it, the checks made before sending (docs/tasks/spec.md), and what is sent to make or change it.
 */

private const val HOURS_A_DAY = 24

/** The next whole hour after [time], where a time picked first starts. */
internal fun nextHourAfter(time: LocalTime): LocalTime = LocalTime((time.hour + 1) % HOURS_A_DAY, 0)

/** A step as the form holds it: [id] for a step the task has, so it keeps its tick; [key] names its row. */
data class StepDraft(
    val key: Int,
    val id: String?,
    val text: String,
)

/** A task as the form holds it. */
data class TaskDraft(
    val title: String,
    val description: String,
    val category: TaskCategory,
    val priority: TaskPriority,
    /** The member it is given to; null for Anyone. Kept while private, for when the member switches it off. */
    val assigneeId: String?,
    val private: Boolean,
    val dueDate: LocalDate?,
    /** Only with a [dueDate]. */
    val dueTime: LocalTime?,
    val steps: List<StepDraft>,
    /** Only with a [dueDate]; null when it doesn't repeat. */
    val repeat: Repeat?,
    /** The points as typed, a whole number from 0 to [TASK_POINTS_MAX]; sent only where a Parent may set them. */
    val points: String = "0",
) {
    /** Whether another step fits: at most [CHECKLIST_MAX_STEPS]. */
    val canAddStep: Boolean get() = steps.size < CHECKLIST_MAX_STEPS

    /** The key the next step added takes, so the form can focus it. */
    val nextStepKey: Int get() = (steps.maxOfOrNull { it.key } ?: -1) + 1
}

/** A new task: given to Anyone, Other and Medium, as the web's form starts it. */
fun newTaskDraft(): TaskDraft =
    TaskDraft(
        title = "",
        description = "",
        category = TaskCategory.Other,
        priority = TaskPriority.Medium,
        assigneeId = null,
        private = false,
        dueDate = null,
        dueTime = null,
        steps = emptyList(),
        repeat = null,
    )

/** [task] as the form holds it to edit it; its steps keep their ids. */
fun taskDraftOf(task: Task): TaskDraft =
    TaskDraft(
        title = task.title,
        description = task.description,
        category = task.category,
        priority = task.priority,
        assigneeId = task.assigneeId,
        private = task.private,
        dueDate = task.dueDate,
        dueTime = task.dueTime?.takeIf { task.dueDate != null },
        steps = task.checklist.mapIndexed { index, step -> StepDraft(key = index, id = step.id, text = step.text) },
        repeat = task.repeat?.takeIf { task.dueDate != null },
        points = task.points.toString(),
    )

/** The due date; no date takes the time and the repeat with it, as the server refuses either without one. */
fun TaskDraft.withDueDate(date: LocalDate?): TaskDraft =
    if (date == null) copy(dueDate = null, dueTime = null, repeat = null) else copy(dueDate = date)

/** The repeat, which needs a date to start from: without one the task is due on [from]. */
fun TaskDraft.withRepeat(
    repeat: Repeat?,
    from: LocalDate,
): TaskDraft = copy(repeat = repeat, dueDate = dueDate ?: from.takeIf { repeat != null })

/** Adds a step of [text] last, while another fits. */
fun TaskDraft.withStepAdded(text: String = ""): TaskDraft {
    if (!canAddStep) return this
    return copy(steps = steps + StepDraft(key = nextStepKey, id = null, text = text))
}

fun TaskDraft.withStepText(
    key: Int,
    text: String,
): TaskDraft = copy(steps = steps.map { if (it.key == key) it.copy(text = text) else it })

/** Moves the step to the place [to], counted from 0, the others closing up around it. */
fun TaskDraft.withStepMoved(
    key: Int,
    to: Int,
): TaskDraft {
    val (moved, others) = steps.partition { it.key == key }
    val place = to.coerceIn(0, others.size)
    return copy(steps = others.take(place) + moved + others.drop(place))
}

fun TaskDraft.withoutStep(key: Int): TaskDraft = copy(steps = steps.filterNot { it.key == key })

/** The steps as they are sent: trimmed, and an emptied one left out. */
fun TaskDraft.sentSteps(): List<StepDraft> = steps.map { it.copy(text = it.text.trim()) }.filter { it.text.isNotEmpty() }

/** What keeps a [TaskDraft] from being sent: the spec's limits. */
enum class TaskDraftProblem {
    NeedsTitle,
    TitleTooLong,
    DescriptionTooLong,

    /** More than [CHECKLIST_MAX_STEPS] steps. */
    TooManySteps,

    /** A step over [CHECKLIST_STEP_MAX_LENGTH] characters. */
    StepTooLong,

    /** A due time needs a due date. */
    TimeWithoutDate,

    /** A repeat needs a due date to start from. */
    RepeatWithoutDate,

    /** Points that aren't a whole number from 0 to [TASK_POINTS_MAX]. */
    PointsInvalid,
}

/** The points typed, or null when they aren't a whole number from 0 to [TASK_POINTS_MAX]. */
val TaskDraft.pointsValue: Int? get() = points.toIntOrNull()?.takeIf { it in 0..TASK_POINTS_MAX }

/** What keeps the draft from being sent; none when it may be. */
fun TaskDraft.problems(): Set<TaskDraftProblem> =
    buildSet {
        val steps = sentSteps()
        if (title.isBlank()) add(TaskDraftProblem.NeedsTitle)
        if (title.trim().length > TASK_TITLE_MAX_LENGTH) add(TaskDraftProblem.TitleTooLong)
        if (description.trim().length > TASK_DESCRIPTION_MAX_LENGTH) add(TaskDraftProblem.DescriptionTooLong)
        if (steps.size > CHECKLIST_MAX_STEPS) add(TaskDraftProblem.TooManySteps)
        if (steps.any { it.text.length > CHECKLIST_STEP_MAX_LENGTH }) add(TaskDraftProblem.StepTooLong)
        if (dueDate == null && dueTime != null) add(TaskDraftProblem.TimeWithoutDate)
        if (dueDate == null && repeat != null) add(TaskDraftProblem.RepeatWithoutDate)
        // A private task has no points, so whatever was typed before it was made private doesn't count.
        if (!private && pointsValue == null) add(TaskDraftProblem.PointsInvalid)
    }

/**
 * The new task, every field given, so the server's defaults never surprise the member. A private task stays given
 * to its owner, so it names nobody. Points go only [withPoints], where a Parent may set them, and only above 0,
 * so the server's 0 is left as it is; a private task has none.
 */
fun newTaskOf(
    draft: TaskDraft,
    withPoints: Boolean = false,
): NewTask =
    NewTask(
        title = draft.title.trim(),
        description = draft.description.trim(),
        category = draft.category,
        priority = draft.priority,
        assigneeId = draft.assigneeId.takeUnless { draft.private },
        private = draft.private,
        dueDate = draft.dueDate,
        dueTime = draft.dueTime.takeIf { draft.dueDate != null },
        checklist = draft.sentSteps().map { it.text },
        repeat = draft.repeat.takeIf { draft.dueDate != null },
        points = draft.pointsValue?.takeIf { withPoints && !draft.private && it > 0 },
    )

/** Makes a task called [title] given to [memberId], the rest as the form starts it; it throws when it couldn't. */
internal suspend fun TasksRepository.addTitled(
    title: String,
    memberId: String,
): Task = createTask(newTaskOf(newTaskDraft().copy(title = title, assigneeId = memberId)))

/**
 * What the member changed in [task], alone: a field left as it was isn't sent, so points a Parent set are never
 * reset; the points go only [withPoints], where a Parent may set them. A private task is never given, so its
 * assignee is never sent. The checklist goes whole when any step changed, a kept step by its id so it keeps its
 * tick.
 */
fun changesOf(
    task: Task,
    draft: TaskDraft,
    withPoints: Boolean = false,
): TaskChanges {
    val next = newTaskOf(draft)
    val steps = draft.sentSteps()
    val stepsChanged =
        steps.size != task.checklist.size ||
            steps.zip(task.checklist).any { (step, before) -> step.id != before.id || step.text != before.text }
    return TaskChanges(
        title = next.title.takeIf { it != task.title },
        description = next.description.takeIf { it != task.description },
        category = next.category.takeIf { it != task.category },
        priority = next.priority.takeIf { it != task.priority },
        assigneeId = FieldChange(next.assigneeId).takeIf { !task.private && next.assigneeId != task.assigneeId },
        dueDate = FieldChange(next.dueDate).takeIf { next.dueDate != task.dueDate },
        dueTime = FieldChange(next.dueTime).takeIf { next.dueTime != task.dueTime },
        checklist = steps.map { ChecklistStepChange(it.id, it.text) }.takeIf { stepsChanged },
        repeat = FieldChange(next.repeat).takeIf { next.repeat != task.repeat },
        points = draft.pointsValue?.takeIf { withPoints && it != task.points },
    )
}
