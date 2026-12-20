package com.nothomealone.tasks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentsScreen
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.comments.FakeCommentsSource
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.ui.SendBackOutcome
import com.nothomealone.tasks.ui.SendBackSheetContent
import com.nothomealone.tasks.ui.TasksContent
import com.nothomealone.tasks.ui.TasksScreenActions
import com.nothomealone.tasks.ui.TasksUiState
import com.nothomealone.tasks.ui.WellDoneSheetContent
import com.nothomealone.tasks.ui.sheet.TaskSheetActions
import com.nothomealone.tasks.ui.sheet.TaskSheetContent
import com.nothomealone.tasks.ui.sheet.TaskUiState
import com.nothomealone.tasks.ui.sheet.rememberTaskItemActions
import com.nothomealone.tasks.ui.today.TasksTodayCardContent
import com.nothomealone.tasks.ui.today.TasksTodayUiState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Tasks (designs 9.1, 9.2 with its overflow holding Send to chat, 9.6), a Parent's tasks waiting for approval and Send back (9.4), a Child's Done! sheet
 * (9.7), its empty My tasks (11.6), a task ticked with Undo (11.11) and its card on Today
 * (3.1) in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`,
 * with [TasksStates]' family on Monday 21 December 2026.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksScreenshotTest {
    @BeforeTest
    fun setMain() {
        // The comments' view model loads at once on the test's thread, so the picture shows them as loaded.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    @Composable
    private fun list(uiState: TasksUiState) {
        TasksContent(uiState = uiState, snackbar = rememberSnackbarHostState(), actions = TasksScreenActions())
    }

    private val ticked = TasksStates.all.first { it.id == "boiler" }.copy(status = TaskStatus.Done, doneBy = ME)

    /** Anna's overdue task, the card's first. */
    private val stairs = TasksStates.all.first { it.id == "stairs" }.copy(assigneeId = ME)

    /** Ticked on the card a moment ago: it stays, struck through, while its snackbar shows. */
    private val watered = ticked.copy(id = "plants", title = "Water the plants", dueTime = null)

    /** The bins' sheet over the list, as a Parent sees it; with [sendToChat], chat offers Send to chat on it. */
    @Composable
    private fun taskScene(sendToChat: Boolean = false) {
        list(TasksStates.state())
        val snackbar = rememberSnackbarHostState()
        val router = remember { fakeItemActionRouter(chatOn = sendToChat) }
        TaskSheetContent(
            state = rememberBottomSheetState(BottomSheetValue.Expanded),
            uiState =
                TaskUiState(
                    task = LoadState.Content(TasksStates.bins, FakeTasksRepository.LOADED_AT),
                    members = TasksStates.members.associateBy { it.id },
                    commentCount = 3,
                    viewer = TasksStates.parent,
                ),
            actions = TaskSheetActions(),
            itemActions = rememberTaskItemActions(TasksStates.bins, NoNavigation, snackbar, router),
            snackbar = snackbar,
        )
    }

    /** What a scene does once shown, as a tap that opens a menu. */
    private val acts: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "9.2-task-menu" to {
                onNode(hasTestTag("task-more")).performClick()
                waitFor(hasText("Send to chat"))
            },
        )

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "9.1-tasks" to { list(TasksStates.state()) },
            "9.2-task" to { taskScene() },
            // The overflow with Delete and, as chat is on, Send to chat.
            "9.2-task-menu" to { taskScene(sendToChat = true) },
            "9.4-tasks-waiting" to { list(TasksStates.state(waitingOnly = true)) },
            "9.4-tasks-send-back" to {
                list(TasksStates.state(waitingOnly = true))
                SendBackSheetContent(
                    state = rememberBottomSheetState(BottomSheetValue.Expanded),
                    task = TasksStates.room,
                    showsPoints = true,
                    onSend = { SendBackOutcome.Done },
                    onDismiss = {},
                )
            },
            "9.6-comments" to { comments() },
            "9.7-tasks-done" to {
                val ticked = TasksStates.room
                list(TasksStates.state(view = TaskView.Mine, tasks = TasksStates.olas, viewer = TasksStates.ola))
                WellDoneSheetContent(
                    state = rememberBottomSheetState(BottomSheetValue.Expanded),
                    task = ticked,
                    name = "Ola",
                    offersUndo = true,
                    onUndo = {},
                    onDismiss = {},
                )
            },
            "11.6-tasks-all-done" to { list(TasksStates.state(view = TaskView.Mine, tasks = emptyList())) },
            "11.11-tasks-undo" to {
                val mine = TasksStates.all.filter { it.assigneeId == ME }.map { if (it.id == ticked.id) ticked else it }
                val snackbar = rememberSnackbarHostState()
                LaunchedEffect(snackbar) { snackbar.show("“Book the boiler service” is done.", actionLabel = "Undo") }
                TasksContent(
                    uiState = TasksStates.state(view = TaskView.Mine, tasks = mine),
                    snackbar = snackbar,
                    actions = TasksScreenActions(),
                )
            },
            "3.1-tasks-card" to {
                Column(modifier = Modifier.fillMaxSize().padding(NhaSpacing.space4)) {
                    TasksTodayCardContent(
                        uiState =
                            TasksTodayUiState(
                                tasks =
                                    LoadState.Content(
                                        listOf(stairs) + TasksStates.all.filter { it.id in setOf("boiler", "cat") } + watered,
                                        FakeTasksRepository.LOADED_AT,
                                    ),
                                today = TasksStates.today,
                                members = TasksStates.members.associateBy { it.id },
                                viewer = TasksStates.parent,
                            ),
                        onOpenTasks = {},
                        onOpenTask = {},
                        onTick = { _, _ -> },
                        onRetry = {},
                    )
                }
            },
        )

    /** Design 9.6: three comments on the bins, one mentioning Jan and one Anna, as Anna. Mentions name members by their UUIDs. */
    @Composable
    private fun comments() {
        val viewModel =
            remember {
                val source =
                    FakeCommentsSource(
                        comments =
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
                            ),
                        viewerId = ANNA_ID,
                    )
                CommentsViewModel(source, FakeMembersRepository(commenters), MutableStateFlow(signedIn))
            }
        // Before the comments' days, so they show their dates whatever day the test runs on.
        val clock = remember { FixedClock(Instant.parse("2026-12-19T12:00:00Z")) }
        CommentsScreen(title = TasksStates.bins.title, viewModel = viewModel, onBack = {}, clock = clock)
    }

    private class FixedClock(
        private val instant: Instant,
    ) : Clock {
        override fun now(): Instant = instant
    }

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
                            CalendarStates.Host(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene() }
                            }
                        }
                        waitForIdle()
                        acts[key]?.invoke(this)
                        waitForIdle()
                        // A sheet is a popup, a root of its own over the screen's: the last root shows both.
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
