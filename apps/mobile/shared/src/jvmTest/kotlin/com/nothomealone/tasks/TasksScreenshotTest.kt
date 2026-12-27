package com.nothomealone.tasks

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.comments.FakeCommentsSource
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shell.mainTabs
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.ui.TaskNotice
import com.nothomealone.tasks.ui.TasksContent
import com.nothomealone.tasks.ui.TasksFilter
import com.nothomealone.tasks.ui.TasksScreenActions
import com.nothomealone.tasks.ui.TasksUiState
import com.nothomealone.tasks.ui.openedTask
import com.nothomealone.tasks.ui.task.TaskSubPanel
import com.nothomealone.tasks.ui.wellDonePanel
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * Tasks as Anna, a Parent, and as Ola, a Child, with its filters and states and what
 * opens from its dock: its options, what it finds, a task with its options, questions and comments,
 * and the Done! panel. In light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, with [TasksStates]' family.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksScreenshotTest {
    @BeforeTest
    fun setMain() {
        // The panels' view models load at once on the test's thread, so the picture shows them as loaded.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun tasks(
        uiState: TasksUiState = TasksStates.state(),
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
        panel: @Composable (SnackbarHostState) -> DockPanel? = { null },
    ) = Scene(fontScale, act) {
        val snackbar = rememberSnackbarHostState()
        TasksContent(uiState, TasksScreenActions(), snackbar, openPanel = panel(snackbar), reminderTime = { "08:00" })
    }

    private val family = TasksStates.all + TasksStates.finished
    private val child = TasksStates.state(tasks = TasksStates.olas, viewer = TasksStates.ola)

    /** A busy family's tasks: more than 20, long sections among them. */
    private val many: List<Task> =
        TasksStates.all +
            listOf(
                "Return the library books",
                "Finish the history project about the Warsaw Uprising",
                "Fix the bathroom tap",
                "Post the parcel to Grandma",
                "Pay for the school trip",
                "Sweep the terrace",
            ).mapIndexed { index, title -> numbered("late", index, title, LocalDate(2026, 12, 14 + index)) } +
            listOf(
                "Water the plants",
                "Set the table",
                "Vacuum the living room",
                "Buy bread",
                "Fold the washing",
                "Sign the school diary",
                "Clean the fish tank",
            ).mapIndexed { index, title -> numbered("today", index, title, TasksStates.today) }

    private fun numbered(
        group: String,
        index: Int,
        title: String,
        due: LocalDate,
    ) = task(id = "$group-$index", title = title, assigneeId = TasksStates.members[index % TasksStates.members.size].id, dueDate = due)

    private val bins: @Composable (SnackbarHostState) -> DockPanel? = {
        openedTask(
            TasksStates.bins,
            it,
            repository =
                remember {
                    FakeTasksRepository(
                        listOf(TasksStates.bins),
                        comments =
                            mapOf("bins" to thread),
                    )
                },
        )
    }

    private fun wellDone(fontScale: Float = 1f) =
        tasks(child, fontScale) {
            wellDonePanel(
                notice = TaskNotice.WellDone(TasksStates.room, offersUndo = true),
                name = "Ola",
                totalNow = 65,
                onNotDone = {},
                onClose = {},
            )
        }

    /** Anna's own tasks as she ticks one of them. */
    private val ticked =
        Scene {
            val snackbar = rememberSnackbarHostState()
            LaunchedEffect(snackbar) { snackbar.show("“Book the boiler service” is done", actionLabel = "Undo") }
            val state = remember { TasksStates.state() }
            val open =
                state.openTasks.map { if (it.id == "boiler") it.copy(status = TaskStatus.Done, doneBy = ME) else it }
            val shown = (state.open as LoadState.Content).let { it.copy(data = it.data.copy(tasks = open)) }
            TasksContent(state.copy(open = shown), TasksScreenActions(), snackbar)
        }

    private val scenes: Map<String, Scene> =
        mapOf(
            "9.1-tasks" to tasks(),
            "9.1-tasks-text-200" to tasks(fontScale = 2f),
            "9.1-tasks-everyone" to tasks(TasksStates.state(TasksFilter.Everyone, many)),
            "9.1-tasks-finished" to tasks(TasksStates.state(TasksFilter.Done, family)),
            "9.1-tasks-offline" to tasks(TasksStates.state().copy(offline = true)),
            "9.1-tasks-could-not-load" to tasks(TasksStates.state().copy(open = LoadState.Error(IOException("No route")))),
            "9.1-tasks-options" to tasks(act = { onNode(hasContentDescription("More options")).performClick() }),
            "9.1-tasks-find" to tasks(act = { onNode(hasSetTextAction()).performTextInput("the") }),
            "9.2-task" to tasks(panel = bins),
            "9.2-task-text-200" to tasks(fontScale = 2f, panel = bins),
            "9.1-tasks-made-through" to tasks(TasksStates.state(TasksFilter.Everyone, TasksStates.assisted)),
            "9.1-tasks-made-through-text-200" to tasks(TasksStates.state(TasksFilter.Everyone, TasksStates.assisted), fontScale = 2f),
            "9.2-task-made-through" to
                tasks(TasksStates.state(TasksFilter.Everyone, TasksStates.assisted)) { openedTask(TasksStates.washing, it) },
            "9.2-task-options" to
                tasks { openedTask(TasksStates.bins, it, TaskSubPanel.Options, router = remember { fakeItemActionRouter() }) },
            "9.2-task-delete" to tasks { openedTask(TasksStates.bins, it, TaskSubPanel.Delete) },
            "9.4-tasks-waiting" to tasks(TasksStates.state(TasksFilter.Waiting)),
            "9.4-task-approve" to tasks { openedTask(TasksStates.room, it) },
            "9.4-tasks-send-back" to
                tasks(act = { onNode(hasTestTag("task-send-back-reason")).performTextInput("The clothes are on the chair") }) {
                    openedTask(TasksStates.room, it, TaskSubPanel.SendBack)
                },
            "9.6-comments" to
                tasks { openedTask(TasksStates.bins, it, TaskSubPanel.Comments, comments = { remember { commentsViewModel() } }) },
            "9.7-tasks-child" to tasks(child),
            "9.7-tasks-done" to wellDone(),
            "9.7-tasks-done-text-200" to wellDone(fontScale = 2f),
            "11.6-tasks-all-done" to tasks(TasksStates.state(tasks = emptyList())),
            "11.11-tasks-undo" to ticked,
        )

    /** Three comments on the bins, one mentioning Jan and one Anna. Mentions name members by their UUIDs. */
    private val thread: List<Comment>
        get() =
            listOf(
                Comment(
                    "c1",
                    TOMEK_ID,
                    "The yellow bin is full again. ${mentionToken(JAN_ID)} can you squash the boxes first?",
                    Instant.parse("2026-12-20T18:02:00Z"),
                ),
                Comment("c2", JAN_ID, "OK, after football.", Instant.parse("2026-12-20T18:10:00Z")),
                Comment(
                    "c3",
                    TOMEK_ID,
                    "${mentionToken(ANNA_ID)} new bags are in the garage, top shelf.",
                    Instant.parse("2026-12-21T07:31:00Z"),
                ),
            )

    private fun commentsViewModel() =
        CommentsViewModel(FakeCommentsSource(thread, viewerId = ANNA_ID), FakeMembersRepository(commenters), MutableStateFlow(signedIn))

    private val signedIn =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.nowak.family")),
            member = SignedInMember(ANNA_ID, "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal"),
            family = Family(name = "Nowakowie"),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            CalendarStates.Host(
                                mode,
                                mainTabs(selected = "More"),
                            ) { WithFontScale(scene.fontScale) { scene.content() } }
                        }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private val commenters =
        listOf(
            Member(ANNA_ID, "Anna", "teal", null, MemberState.Active),
            Member(JAN_ID, "Jan", "green", null, MemberState.Active),
            Member(TOMEK_ID, "Tomek", "orange", null, MemberState.Active),
        )

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val ANNA_ID = "0b6f1c2e-4a51-4d0e-9a51-000000000001"
        const val JAN_ID = "0b6f1c2e-4a51-4d0e-9a51-000000000003"
        const val TOMEK_ID = "0b6f1c2e-4a51-4d0e-9a51-000000000004"
    }
}
