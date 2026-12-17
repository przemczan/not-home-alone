package com.nothomealone.tasks

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.TasksUiState
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime

/**
 * The tasks as their screens' tests and screenshots draw them: the family of design 9.1 on Monday 21 December
 * 2026, Anna ([ME]) a Parent who may edit, Ola ([OTHER]) her daughter, Jan and Tomek.
 */
object TasksStates {
    const val JAN = "m3"
    const val TOMEK = "m4"

    val today: LocalDate = LocalDate(2026, 12, 21)

    val members: List<Member> =
        listOf(
            Member(ME, "Anna", "teal", null, MemberState.Active),
            Member(OTHER, "Ola", "pink", null, MemberState.Active),
            Member(JAN, "Jan", "green", null, MemberState.Active),
            Member(TOMEK, "Tomek", "orange", null, MemberState.Active),
        )

    /** Anna as a Parent who may edit, the design's viewer. */
    val parent: TaskViewer = taskViewer(role = MemberRole.Parent, permission = ModulePermission.Edit)

    val binsRepeat: Repeat = Repeat.Weekly(1, setOf(DayOfWeek.TUESDAY, DayOfWeek.FRIDAY), RepeatEnd.Never)

    /** "Take the bins out", Jan's weekly chore with its checklist, as the sheet of design 9.2 shows it. */
    val bins: Task =
        task(
            id = "bins",
            title = "Take the bins out",
            description = "Paper and plastic go out on Tuesdays and Fridays. New bags are under the sink.",
            category = TaskCategory.Cleaning,
            assigneeId = JAN,
            ownerId = ME,
            dueDate = today,
            dueTime = LocalTime(18, 0),
            repeat = binsRepeat,
            checklist =
                listOf(
                    ChecklistStep("s1", "Kitchen bin", ticked = true),
                    ChecklistStep("s2", "Bathroom bins", ticked = false),
                    ChecklistStep("s3", "Boxes to the yellow bin", ticked = false),
                ),
        )

    /** Design 9.1's All view, under each of its groups. */
    val all: List<Task> =
        listOf(
            task(id = "stairs", title = "Hoover the stairs", assigneeId = JAN, dueDate = LocalDate(2026, 12, 13)),
            task(id = "boiler", title = "Book the boiler service", assigneeId = ME, dueDate = today, dueTime = LocalTime(12, 0)),
            bins,
            task(
                id = "cat",
                title = "Feed the cat",
                category = TaskCategory.PetCare,
                assigneeId = null,
                dueDate = today,
                repeat = Repeat.Daily(1, RepeatEnd.Never),
            ),
            task(
                id = "room",
                title = "Tidy your room",
                assigneeId = OTHER,
                dueDate = today,
                status = TaskStatus.WaitingForApproval,
                doneBy = OTHER,
            ),
            task(
                id = "presents",
                title = "Wrap Jan's presents",
                assigneeId = TOMEK,
                dueDate = LocalDate(2026, 12, 24),
                priority = TaskPriority.High,
                checklist = listOf(ChecklistStep("p1", "Paper", ticked = true), ChecklistStep("p2", "Ribbon", ticked = false)),
            ),
            task(
                id = "library",
                title = "Renew Ola's library card",
                assigneeId = ME,
                dueDate = LocalDate(2027, 1, 8),
                dueTime = LocalTime(9, 30),
            ),
            task(id = "plumber", title = "Call the plumber", assigneeId = ME, dueDate = null, private = true, ownerId = ME),
        )

    /** The Tasks screen on [view] with [tasks], as [viewer] sees it. */
    fun state(
        view: TaskView = TaskView.All,
        tasks: List<Task> = all,
        viewer: TaskViewer = parent,
        hasMore: Boolean = false,
    ): TasksUiState =
        TasksUiState(
            view = view,
            tasks = LoadState.Content(TaskList(tasks, hasMore), FakeTasksRepository.LOADED_AT),
            today = today,
            members = members.associateBy { it.id },
            viewer = viewer,
        )
}
