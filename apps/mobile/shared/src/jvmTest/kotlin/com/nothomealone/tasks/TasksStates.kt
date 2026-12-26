package com.nothomealone.tasks

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.SentBack
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.TasksFilter
import com.nothomealone.tasks.ui.TasksUiState
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The tasks as their screens' tests and screenshots draw them: the family on Monday 21 December
 * 2026 in Warsaw, with Rewards on, Anna ([ME]) a Parent who may edit, Ola ([OTHER]) her daughter, Jan and Tomek.
 */
object TasksStates {
    const val JAN = "m3"
    const val TOMEK = "m4"

    val today: LocalDate = LocalDate(2026, 12, 21)
    val zone: TimeZone = TimeZone.of("Europe/Warsaw")

    /** Monday 21 December 2026, 12:00 in Warsaw, so the screenshots don't follow the day they're taken on. */
    val clock: Clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T11:00:00Z")
        }

    val members: List<Member> =
        listOf(
            Member(ME, "Anna", "teal", null, MemberState.Active),
            Member(OTHER, "Ola", "pink", null, MemberState.Active),
            Member(JAN, "Jan", "green", null, MemberState.Active),
            Member(TOMEK, "Tomek", "orange", null, MemberState.Active),
        )

    /** Anna as a Parent who may edit, with Rewards on, the design's viewer. */
    val parent: TaskViewer = taskViewer(role = MemberRole.Parent, permission = ModulePermission.Edit, rewardsOn = true)

    /** Ola as a Child who may view tasks, with Rewards on. */
    val ola: TaskViewer = taskViewer(memberId = OTHER, rewardsOn = true)

    val binsRepeat: Repeat = Repeat.Weekly(1, setOf(DayOfWeek.TUESDAY, DayOfWeek.FRIDAY), RepeatEnd.Never)

    /** "Take the bins out", Jan's weekly chore with its checklist. */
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
            points = 5,
            repeat = binsRepeat,
            checklist =
                listOf(
                    ChecklistStep("s1", "Kitchen bin", ticked = true),
                    ChecklistStep("s2", "Bathroom bins", ticked = false),
                    ChecklistStep("s3", "Boxes to the yellow bin", ticked = false),
                ),
        )

    /** Ola's room, which she marked done on Monday 14 December at 18:20, waiting for a Parent's approval. */
    val room: Task =
        task(
            id = "room",
            title = "Tidy your room",
            assigneeId = OTHER,
            dueDate = today,
            points = 10,
            status = TaskStatus.WaitingForApproval,
            doneBy = OTHER,
            doneAt = Instant.parse("2026-12-14T17:20:00Z"),
        )

    /** Jan's dishwasher, which he marked done on Tuesday 15 December at 07:55, waiting for a Parent's approval. */
    val dishes: Task =
        task(
            id = "dishes",
            title = "Empty the dishwasher",
            assigneeId = JAN,
            dueDate = today,
            points = 5,
            status = TaskStatus.WaitingForApproval,
            doneBy = JAN,
            doneAt = Instant.parse("2026-12-15T06:55:00Z"),
        )

    /** The family's open tasks, some under each group. */
    val all: List<Task> =
        listOf(
            task(id = "stairs", title = "Hoover the stairs", assigneeId = JAN, dueDate = LocalDate(2026, 12, 13), points = 10),
            task(id = "boiler", title = "Book the boiler service", assigneeId = ME, dueDate = today, dueTime = LocalTime(12, 0)),
            bins,
            task(
                id = "cat",
                title = "Feed the cat",
                category = TaskCategory.PetCare,
                assigneeId = null,
                dueDate = today,
                points = 2,
                repeat = Repeat.Daily(1, RepeatEnd.Never),
            ),
            room,
            dishes,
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

    /** The washing machine, which Home Assistant gave to anyone that morning. */
    val washing: Task =
        task(id = "washing", title = "Empty the washing machine", assigneeId = null, dueDate = today)
            .copy(
                createdAt = Instant.parse("2026-12-21T07:52:00Z"),
                madeThrough = MadeThrough(added = ThroughConnection("c2", "Home Assistant", null)),
            )

    /** What Home Assistant added and Anna had Claude add or change. */
    val assisted: List<Task> =
        listOf(
            washing,
            task(id = "parcel", title = "Take the parcel back", assigneeId = ME, dueDate = today, dueTime = LocalTime(18, 0))
                .copy(madeThrough = MadeThrough(added = ThroughConnection("c1", "Claude", ME))),
            task(id = "filter", title = "Change the filter in the kitchen hood", assigneeId = TOMEK, dueDate = LocalDate(2026, 12, 22))
                .copy(madeThrough = MadeThrough(changed = ThroughConnection("c1", "Claude", ME))),
        )

    /** Ola's bed, which a Parent sent back with a reason. */
    val bed: Task =
        task(
            id = "bed",
            title = "Make your bed",
            assigneeId = OTHER,
            dueDate = today,
            points = 5,
            sentBack = SentBack(Instant.parse("2026-12-21T07:00:00Z"), "The pillows are on the floor"),
        )

    /** Ola's own tasks, her room waiting for approval and her bed sent back. */
    val olas: List<Task> =
        listOf(
            bed,
            room,
            task(
                id = "piano",
                title = "Practise the piano",
                assigneeId = OTHER,
                dueDate = today,
                dueTime = LocalTime(17, 0),
                points = 5,
                repeat = binsRepeat,
            ),
            task(
                id = "reading",
                title = "Read for 20 minutes",
                assigneeId = OTHER,
                dueDate = today,
                points = 2,
                repeat = Repeat.Daily(1, RepeatEnd.Never),
            ),
            task(id = "spelling", title = "Spelling homework", assigneeId = OTHER, dueDate = LocalDate(2026, 12, 23), points = 5),
        )

    /** What Anna's family finished, newest first: her own today, and two a Parent approved the day before. */
    val finished: List<Task> =
        listOf(
            task(
                id = "photo",
                title = "Send the class photo",
                assigneeId = ME,
                status = TaskStatus.Done,
                doneAt = Instant.parse("2026-12-21T08:15:00Z"),
            ),
            task(
                id = "hamster",
                title = "Clean the hamster cage",
                assigneeId = JAN,
                points = 15,
                status = TaskStatus.Done,
                doneBy = JAN,
                doneAt = Instant.parse("2026-12-20T15:00:00Z"),
            ).copy(approvedBy = TOMEK),
            task(
                id = "potatoes",
                title = "Peel the potatoes",
                assigneeId = OTHER,
                points = 5,
                status = TaskStatus.Done,
                doneBy = OTHER,
                doneAt = Instant.parse("2026-12-20T11:00:00Z"),
            ).copy(approvedBy = ME),
        )

    /** The Tasks screen with [filter] picked over [tasks], open and done ones, as [viewer] sees it. */
    fun state(
        filter: TasksFilter = TasksFilter.Yours,
        tasks: List<Task> = all,
        viewer: TaskViewer = parent,
    ): TasksUiState {
        val (done, open) = tasks.partition { it.status == TaskStatus.Done }
        return TasksUiState(
            picked = filter,
            open = LoadState.Content(TaskList(open, hasMore = false), FakeTasksRepository.LOADED_AT),
            done = LoadState.Content(TaskList(done, hasMore = false), FakeTasksRepository.LOADED_AT),
            today = today,
            zone = zone,
            members = members.associateBy { it.id },
            viewer = viewer,
        )
    }
}
