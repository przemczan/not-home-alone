package com.nothomealone.tasks.ui.form

import com.nothomealone.data.api.FieldChange
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.data.CHECKLIST_MAX_STEPS
import com.nothomealone.tasks.data.CHECKLIST_STEP_MAX_LENGTH
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.ChecklistStepChange
import com.nothomealone.tasks.data.TASK_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskChanges
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.task
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The task form's rules (design 9.3, docs/tasks/spec.md), as the web's task-form.tsx. */
class TaskDraftTest {
    private val weekly = Repeat.Weekly(interval = 1, weekdays = setOf(DayOfWeek.MONDAY), ends = RepeatEnd.Never)
    private val titled = newTaskDraft().copy(title = "Practise the piano")

    @Test
    fun aNewTaskIsForAnyoneOtherAndMedium() {
        val draft = newTaskDraft()

        assertNull(draft.assigneeId)
        assertEquals(TaskCategory.Other, draft.category)
        assertEquals(TaskPriority.Medium, draft.priority)
        assertFalse(draft.private)
        assertEquals(setOf(TaskDraftProblem.NeedsTitle), draft.problems())
    }

    @Test
    fun theSpecsLimitsAreProblems() {
        assertEquals(emptySet(), titled.problems())
        assertEquals(setOf(TaskDraftProblem.NeedsTitle), titled.copy(title = "   ").problems())
        assertEquals(setOf(TaskDraftProblem.TitleTooLong), titled.copy(title = "a".repeat(TASK_TITLE_MAX_LENGTH + 1)).problems())
        assertEquals(
            setOf(TaskDraftProblem.DescriptionTooLong),
            titled.copy(description = "a".repeat(TASK_DESCRIPTION_MAX_LENGTH + 1)).problems(),
        )
        val longStep = StepDraft(key = 0, id = null, text = "a".repeat(CHECKLIST_STEP_MAX_LENGTH + 1))
        assertEquals(setOf(TaskDraftProblem.StepTooLong), titled.copy(steps = listOf(longStep)).problems())
        val tooMany = (0..CHECKLIST_MAX_STEPS).map { StepDraft(key = it, id = null, text = "Step $it") }
        assertEquals(setOf(TaskDraftProblem.TooManySteps), titled.copy(steps = tooMany).problems())
    }

    @Test
    fun aTimeAndARepeatNeedADate() {
        assertEquals(setOf(TaskDraftProblem.TimeWithoutDate), titled.copy(dueTime = LocalTime(17, 0)).problems())
        assertEquals(setOf(TaskDraftProblem.RepeatWithoutDate), titled.copy(repeat = weekly).problems())
    }

    @Test
    fun clearingTheDateClearsTheTimeAndTheRepeat() {
        val dated = titled.copy(dueDate = LocalDate(2026, 12, 21), dueTime = LocalTime(17, 0), repeat = weekly)

        val cleared = dated.withDueDate(null)

        assertNull(cleared.dueTime)
        assertNull(cleared.repeat)
        assertEquals(emptySet(), cleared.problems())
    }

    @Test
    fun stepsStopAtTheLimit() {
        val full = (1..CHECKLIST_MAX_STEPS).fold(titled) { draft, _ -> draft.withStepAdded() }

        assertEquals(CHECKLIST_MAX_STEPS, full.steps.size)
        assertFalse(full.canAddStep)
        assertEquals(full, full.withStepAdded())
        assertEquals(CHECKLIST_MAX_STEPS, full.steps.distinctBy { it.key }.size)
    }

    @Test
    fun aStepMovesToItsNewPlace() {
        val draft = listOf("Scales", "Etude", "Sight-reading").fold(titled) { draft, text -> draft.withStepAdded(text) }

        assertEquals(listOf("Etude", "Sight-reading", "Scales"), draft.withStepMoved(key = 0, to = 2).steps.map { it.text })
        assertEquals(listOf("Sight-reading", "Scales", "Etude"), draft.withStepMoved(key = 2, to = 0).steps.map { it.text })
        assertEquals(draft, draft.withStepMoved(key = 0, to = -1))
    }

    @Test
    fun aNewTaskSendsEveryFieldWithItsStepsTrimmedAndEmptiedOnesLeftOut() {
        val draft =
            titled
                .copy(title = "  Practise the piano ", assigneeId = OTHER, dueDate = LocalDate(2026, 12, 17), dueTime = LocalTime(17, 0))
                .withStepAdded()
                .withStepAdded()
                .withStepAdded()
                .let { it.withStepText(0, " Scales ").withStepText(2, "Etude") }

        val sent = newTaskOf(draft)

        assertEquals("Practise the piano", sent.title)
        assertEquals(OTHER, sent.assigneeId)
        assertEquals(listOf("Scales", "Etude"), sent.checklist)
        assertEquals(LocalTime(17, 0), sent.dueTime)
        assertNull(sent.points)
    }

    @Test
    fun aPrivateTaskNamesNobody() {
        val sent = newTaskOf(titled.copy(assigneeId = OTHER, private = true))

        assertTrue(sent.private)
        assertNull(sent.assigneeId)
    }

    @Test
    fun anUntouchedTaskChangesNothing() {
        val given = task(points = 5, checklist = listOf(ChecklistStep("s1", "Scales", ticked = true)), repeat = weekly)

        assertTrue(changesOf(given, taskDraftOf(given)).isEmpty)
    }

    @Test
    fun onlyTheChangedFieldsAreSentAndNeverThePoints() {
        val given = task(points = 5, dueTime = LocalTime(17, 0))

        val changes = changesOf(given, taskDraftOf(given).copy(title = "Take the bins out tonight", priority = TaskPriority.High))

        assertEquals(TaskChanges(title = "Take the bins out tonight", priority = TaskPriority.High), changes)
        assertNull(changes.points)
    }

    @Test
    fun clearingTheDateSendsTheDateTimeAndRepeatCleared() {
        val given = task(dueTime = LocalTime(17, 0), repeat = weekly)

        val changes = changesOf(given, taskDraftOf(given).withDueDate(null))

        assertEquals(TaskChanges(dueDate = FieldChange(null), dueTime = FieldChange(null), repeat = FieldChange(null)), changes)
    }

    @Test
    fun givingToAnyoneSendsANullAssignee() {
        val given = task(assigneeId = OTHER)

        assertEquals(TaskChanges(assigneeId = FieldChange(null)), changesOf(given, taskDraftOf(given).copy(assigneeId = null)))
    }

    @Test
    fun aPrivateTasksAssigneeIsNeverSent() {
        val given = task(private = true, assigneeId = OTHER, ownerId = OTHER)

        assertTrue(changesOf(given, taskDraftOf(given).copy(assigneeId = null)).isEmpty)
    }

    @Test
    fun editingTheChecklistKeepsTheKeptStepsIdsAndNewStepsHaveNone() {
        val given =
            task(
                checklist =
                    listOf(
                        ChecklistStep("s1", "Scales", ticked = true),
                        ChecklistStep("s2", "Arpeggios", ticked = false),
                        ChecklistStep("s3", "Etude", ticked = false),
                    ),
            )
        val draft = taskDraftOf(given)
        val edited =
            draft
                .withoutStep(draft.steps[1].key)
                .withStepText(draft.steps[2].key, "Etude no. 2")
                .withStepAdded()
                .let { it.withStepText(it.steps.last().key, "Sight-reading") }

        val changes = changesOf(given, edited)

        assertEquals(
            listOf(
                ChecklistStepChange("s1", "Scales"),
                ChecklistStepChange("s3", "Etude no. 2"),
                ChecklistStepChange(null, "Sight-reading"),
            ),
            changes.checklist,
        )
        assertEquals(TaskChanges(checklist = changes.checklist), changes)
    }

    @Test
    fun anEmptyStepAddedChangesNothing() {
        val given = task(checklist = listOf(ChecklistStep("s1", "Scales", ticked = true)))

        assertTrue(changesOf(given, taskDraftOf(given).withStepAdded()).isEmpty)
    }

    // Points, a Parent's while Rewards is on.

    @Test
    fun pointsAreAWholeNumberFrom0To100() {
        assertEquals(emptySet(), titled.copy(points = "100").problems())
        assertEquals(emptySet(), titled.copy(points = "0").problems())
        assertEquals(setOf(TaskDraftProblem.PointsInvalid), titled.copy(points = "101").problems())
        assertEquals(setOf(TaskDraftProblem.PointsInvalid), titled.copy(points = "").problems())
        // A private task has none, whatever was typed.
        assertEquals(emptySet(), titled.copy(points = "", private = true).problems())
    }

    @Test
    fun aNewTaskSendsItsPointsOnlyWhereAParentSetsThem() {
        val draft = titled.copy(points = "5")

        assertEquals(5, newTaskOf(draft, withPoints = true).points)
        assertNull(newTaskOf(draft).points)
        assertNull(newTaskOf(titled, withPoints = true).points)
        assertNull(newTaskOf(draft.copy(private = true), withPoints = true).points)
    }

    @Test
    fun anEditSendsThePointsOnlyWhenChanged() {
        val given = task(points = 5)

        assertEquals(TaskChanges(points = 10), changesOf(given, taskDraftOf(given).copy(points = "10"), withPoints = true))
        assertEquals(TaskChanges(points = 0), changesOf(given, taskDraftOf(given).copy(points = "0"), withPoints = true))
        assertTrue(changesOf(given, taskDraftOf(given), withPoints = true).isEmpty)
        assertTrue(changesOf(given, taskDraftOf(given).copy(points = "10")).isEmpty)
    }
}
