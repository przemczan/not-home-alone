package com.nothomealone.tasks.data

import com.nothomealone.api.models.AddTaskComment201Response
import com.nothomealone.api.models.ChangeTask200Response
import com.nothomealone.api.models.ChangeTaskRequest
import com.nothomealone.api.models.ChangeTaskRequestChecklistInner
import com.nothomealone.api.models.CreateCalendarEventRequestRepeatOneOfEndsOneOf
import com.nothomealone.api.models.CreateTask201Response
import com.nothomealone.api.models.CreateTaskRequest
import com.nothomealone.api.models.CreateTaskRequestChecklistInner
import com.nothomealone.api.models.GetTask200Response
import com.nothomealone.api.models.GetTaskReminderSetting200Response
import com.nothomealone.api.models.ListTaskAssignees200ResponseAssigneesInner
import com.nothomealone.api.models.ListTaskComments200ResponseCommentsInner
import com.nothomealone.api.models.ListTasks200ResponseTasksInner
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerChecklistInner
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeat
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOf
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOf1
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOf2
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOf3
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOfEnds
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf1
import com.nothomealone.api.models.ListTasks200ResponseTasksInnerSentBack
import com.nothomealone.api.models.MarkTaskDone200Response
import com.nothomealone.api.models.SetTaskReminderSetting200Response
import com.nothomealone.api.models.UndoTaskDone200Response
import com.nothomealone.comments.Comment
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.madeThroughOf
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.isoDayNumber
import kotlin.time.Instant

// The generator makes one class per route for the same task; each maps through the fields they share.

internal fun ListTasks200ResponseTasksInner.toTask(): Task =
    taskOf(
        idOf(id),
        title,
        description,
        category.value,
        priority.value,
        assigneeId,
        `private`,
        ownerId,
        dueDate,
        dueTime,
        points,
        status.value,
        doneBy,
        doneAt,
        pointsMemberId,
        pointsAdded.toInt(),
        approvedBy,
        approvedAt,
        sentBack,
        createdAt,
        checklist,
        repeat,
        seriesId,
        madeThroughOf(addedThrough, changedThrough),
    )

internal fun GetTask200Response.toTask(): Task =
    taskOf(
        idOf(id),
        title,
        description,
        category.value,
        priority.value,
        assigneeId,
        `private`,
        ownerId,
        dueDate,
        dueTime,
        points,
        status.value,
        doneBy,
        doneAt,
        pointsMemberId,
        pointsAdded.toInt(),
        approvedBy,
        approvedAt,
        sentBack,
        createdAt,
        checklist,
        repeat,
        seriesId,
        madeThroughOf(addedThrough, changedThrough),
    )

internal fun CreateTask201Response.toTask(): Task =
    taskOf(
        idOf(id),
        title,
        description,
        category.value,
        priority.value,
        assigneeId,
        `private`,
        ownerId,
        dueDate,
        dueTime,
        points,
        status.value,
        doneBy,
        doneAt,
        pointsMemberId,
        pointsAdded.toInt(),
        approvedBy,
        approvedAt,
        sentBack,
        createdAt,
        checklist,
        repeat,
        seriesId,
        madeThroughOf(addedThrough, changedThrough),
    )

internal fun ChangeTask200Response.toTask(): Task =
    taskOf(
        idOf(id),
        title,
        description,
        category.value,
        priority.value,
        assigneeId,
        `private`,
        ownerId,
        dueDate,
        dueTime,
        points,
        status.value,
        doneBy,
        doneAt,
        pointsMemberId,
        pointsAdded.toInt(),
        approvedBy,
        approvedAt,
        sentBack,
        createdAt,
        checklist,
        repeat,
        seriesId,
        madeThroughOf(addedThrough, changedThrough),
    )

internal fun MarkTaskDone200Response.toMarkedDone(): MarkedDone =
    MarkedDone(
        task =
            taskOf(
                idOf(id),
                title,
                description,
                category.value,
                priority.value,
                assigneeId,
                `private`,
                ownerId,
                dueDate,
                dueTime,
                points,
                status.value,
                doneBy,
                doneAt,
                pointsMemberId,
                pointsAdded.toInt(),
                approvedBy,
                approvedAt,
                sentBack,
                createdAt,
                checklist,
                repeat,
                seriesId,
                madeThroughOf(addedThrough, changedThrough),
            ),
        nextTaskId = nextTaskId,
    )

internal fun UndoTaskDone200Response.toUndoneDone(): UndoneDone =
    UndoneDone(
        task =
            taskOf(
                idOf(id),
                title,
                description,
                category.value,
                priority.value,
                assigneeId,
                `private`,
                ownerId,
                dueDate,
                dueTime,
                points,
                status.value,
                doneBy,
                doneAt,
                pointsMemberId,
                pointsAdded.toInt(),
                approvedBy,
                approvedAt,
                sentBack,
                createdAt,
                checklist,
                repeat,
                seriesId,
                madeThroughOf(addedThrough, changedThrough),
            ),
        nextTask = NextTaskOutcome.of(nextTask.value),
    )

/** The generated task answers mark the id optional; the server always sends it. */
private fun idOf(id: String?): String = checkNotNull(id) { "The server answered a task with no id" }

@Suppress("LongParameterList")
private fun taskOf(
    id: String,
    title: String,
    description: String,
    category: String,
    priority: String,
    assigneeId: String?,
    private: Boolean,
    ownerId: String,
    dueDate: LocalDate?,
    dueTime: String?,
    points: Int,
    status: String,
    doneBy: String?,
    doneAt: Instant?,
    pointsMemberId: String?,
    pointsAdded: Int,
    approvedBy: String?,
    approvedAt: Instant?,
    sentBack: ListTasks200ResponseTasksInnerSentBack?,
    createdAt: Instant,
    checklist: List<ListTasks200ResponseTasksInnerChecklistInner>,
    repeat: ListTasks200ResponseTasksInnerRepeat?,
    seriesId: String?,
    madeThrough: MadeThrough,
): Task =
    Task(
        id = id,
        title = title,
        description = description,
        category = TaskCategory.of(category),
        priority = TaskPriority.of(priority),
        assigneeId = assigneeId,
        private = private,
        ownerId = ownerId,
        dueDate = dueDate,
        dueTime = dueTime?.let(::timeOf),
        points = points,
        status = TaskStatus.of(status),
        doneBy = doneBy,
        doneAt = doneAt,
        pointsMemberId = pointsMemberId,
        pointsAdded = pointsAdded,
        approvedBy = approvedBy,
        approvedAt = approvedAt,
        sentBack = sentBack?.let { SentBack(it.at, it.reason) },
        createdAt = createdAt,
        checklist = checklist.map { ChecklistStep(it.id, it.text, it.ticked) },
        repeat = repeat?.toRepeat(),
        seriesId = seriesId,
        madeThrough = madeThrough,
    )

/** A wall-clock time the server writes as `HH:MM`. */
internal fun timeOf(text: String): LocalTime = LocalTime.parse(text)

/** A wall-clock time as the server takes it, `HH:MM`. */
internal fun LocalTime.toApiTime(): String = "${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}"

/** The server's repeat rule as the app's [Repeat]; the same shape as the calendar's, in the tasks' own models. */
internal fun ListTasks200ResponseTasksInnerRepeat.toRepeat(): Repeat =
    when (val rule = actualInstance) {
        is ListTasks200ResponseTasksInnerRepeatOneOf -> {
            Repeat.Daily(rule.interval, rule.ends.toRepeatEnd())
        }

        is ListTasks200ResponseTasksInnerRepeatOneOf1 -> {
            Repeat.Weekly(rule.interval, rule.weekdays.map(::DayOfWeek).toSet(), rule.ends.toRepeatEnd())
        }

        is ListTasks200ResponseTasksInnerRepeatOneOf2 -> {
            Repeat.Monthly(rule.interval, rule.dayOfMonth, rule.ends.toRepeatEnd())
        }

        is ListTasks200ResponseTasksInnerRepeatOneOf3 -> {
            Repeat.Yearly(rule.interval, rule.ends.toRepeatEnd())
        }

        else -> {
            error("The server answered an unknown repeat rule")
        }
    }

// The generator reuses the calendar's model for the end that never comes, the one shape both share.
private fun ListTasks200ResponseTasksInnerRepeatOneOfEnds.toRepeatEnd(): RepeatEnd =
    when (val end = actualInstance) {
        is CreateCalendarEventRequestRepeatOneOfEndsOneOf -> RepeatEnd.Never
        is ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf -> RepeatEnd.On(end.date)
        is ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf1 -> RepeatEnd.After(end.times)
        else -> error("The server answered an unknown end of a repeat")
    }

/** The app's [Repeat] as the server's rule; weekdays are ISO numbers, 1 Monday to 7 Sunday, in order. */
internal fun Repeat.toApiRepeat(): ListTasks200ResponseTasksInnerRepeat {
    val ends = ends.toApiRepeatEnd()
    val rule =
        when (this) {
            is Repeat.Daily -> {
                ListTasks200ResponseTasksInnerRepeatOneOf(ListTasks200ResponseTasksInnerRepeatOneOf.Unit.day, interval, ends)
            }

            is Repeat.Weekly -> {
                ListTasks200ResponseTasksInnerRepeatOneOf1(
                    ListTasks200ResponseTasksInnerRepeatOneOf1.Unit.week,
                    interval,
                    weekdays.map { it.isoDayNumber }.sorted(),
                    ends,
                )
            }

            is Repeat.Monthly -> {
                ListTasks200ResponseTasksInnerRepeatOneOf2(
                    ListTasks200ResponseTasksInnerRepeatOneOf2.Unit.month,
                    interval,
                    dayOfMonth,
                    ends,
                )
            }

            is Repeat.Yearly -> {
                ListTasks200ResponseTasksInnerRepeatOneOf3(ListTasks200ResponseTasksInnerRepeatOneOf3.Unit.year, interval, ends)
            }
        }
    return ListTasks200ResponseTasksInnerRepeat(rule)
}

private fun RepeatEnd.toApiRepeatEnd(): ListTasks200ResponseTasksInnerRepeatOneOfEnds =
    ListTasks200ResponseTasksInnerRepeatOneOfEnds(
        when (this) {
            RepeatEnd.Never -> {
                CreateCalendarEventRequestRepeatOneOfEndsOneOf(CreateCalendarEventRequestRepeatOneOfEndsOneOf.Kind.never)
            }

            is RepeatEnd.On -> {
                ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf(ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf.Kind.on, date)
            }

            is RepeatEnd.After -> {
                ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf1(ListTasks200ResponseTasksInnerRepeatOneOfEndsOneOf1.Kind.after, times)
            }
        },
    )

/**
 * The new task as the server takes it; a field left null is left out, so [NewTask.points] unset takes the
 * server's 0, and a private task sends no assignee, as the server gives it to its owner.
 */
internal fun NewTask.toCreateRequest(): CreateTaskRequest =
    CreateTaskRequest(
        title = title,
        description = description,
        category = CreateTaskRequest.Category.entries.first { it.value == category.apiValue },
        priority = CreateTaskRequest.Priority.entries.first { it.value == priority.apiValue },
        assigneeId = assigneeId.takeUnless { private },
        `private` = private,
        dueDate = dueDate,
        dueTime = dueTime?.takeIf { dueDate != null }?.toApiTime(),
        checklist = checklist.map(::CreateTaskRequestChecklistInner),
        repeat = repeat?.toApiRepeat(),
        points = points,
    )

/**
 * The fields set in [TaskChanges], as the generated model holds them. A cleared field is null here as much as
 * one left as it is: [changeTaskBody] tells them apart.
 */
internal fun TaskChanges.toApiChanges(): ChangeTaskRequest =
    ChangeTaskRequest(
        title = title,
        description = description,
        category = category?.let { changed -> ChangeTaskRequest.Category.entries.first { it.value == changed.apiValue } },
        priority = priority?.let { changed -> ChangeTaskRequest.Priority.entries.first { it.value == changed.apiValue } },
        assigneeId = assigneeId?.value,
        dueDate = dueDate?.value,
        dueTime = dueTime?.value?.toApiTime(),
        checklist = checklist?.map { ChangeTaskRequestChecklistInner(text = it.text, id = it.id) },
        repeat = repeat?.value?.toApiRepeat(),
        points = points,
    )

/** A member who may be given tasks; one with no id, which the server never answers, is left out. */
internal fun ListTaskAssignees200ResponseAssigneesInner.toTaskAssignee(): TaskAssignee? = memberId?.let { TaskAssignee(it, displayName) }

internal fun ListTaskComments200ResponseCommentsInner.toComment(): Comment = Comment(id, authorId, body, createdAt)

internal fun AddTaskComment201Response.toComment(): Comment = Comment(id, authorId, body, createdAt)

internal fun GetTaskReminderSetting200Response.toReminderSetting(): TaskReminderSetting =
    TaskReminderSetting(timeOf(dayTime), minutesBefore)

internal fun SetTaskReminderSetting200Response.toReminderSetting(): TaskReminderSetting =
    TaskReminderSetting(timeOf(dayTime), minutesBefore)

/** The setting as the server takes it; the route takes the same shape it answers. */
internal fun TaskReminderSetting.toApi(): GetTaskReminderSetting200Response =
    GetTaskReminderSetting200Response(dayTime.toApiTime(), minutesBefore)
