package com.nothomealone.tasks.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.error
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.MarkedDone
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskAssignee
import com.nothomealone.tasks.data.TaskChanges
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.UndoneDone
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.client.request.get
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Instant

/** The task reminder setting in Settings › Notifications, at the top of the Tasks group. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskReminderSettingTest {
    private val repository = FakeReminderRepository(TaskReminderSetting(dayTime = LocalTime(9, 30), minutesBefore = 60))

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    @Composable
    private fun Screen() {
        val model = remember { TaskReminderSettingViewModel(repository) }
        NhaTheme {
            NotificationSettingsContent(
                uiState = NotificationSettingsStates.loaded(NotificationSettingsStates.short),
                actions = NotificationSettingsActions(),
                snackbar = rememberSnackbarHostState(),
                deviceSection = NotificationsDeviceSection.None,
                moduleSections = mapOf(ModuleKeys.TASKS to TasksNotificationSettings { model }),
            )
        }
    }

    private fun ComposeUiTest.top(matcher: SemanticsMatcher): Float =
        onNode(matcher, useUnmergedTree = true)
            .fetchSemanticsNode()
            .boundsInRoot.top

    @Test
    fun theSectionShowsTheLoadedSettingAtTheTopOfTheTasksGroup() =
        runComposeUiTest {
            setContent { Screen() }
            waitFor(hasText("09:30"))

            onNode(hasText("1 hour before")).assertExists()
            val tasks = top(hasText("Tasks"))
            val dayTime = top(hasText("Reminders: only a date"))
            val minutesBefore = top(hasText("Reminders: with a time"))
            val firstType = top(hasText("Tasks given to you"))
            assertTrue(tasks < dayTime && dayTime < minutesBefore && minutesBefore < firstType)
        }

    @Test
    fun choosingAnotherTimeBeforeSavesIt() =
        runComposeUiTest {
            setContent { Screen() }
            waitFor(hasText("1 hour before"))

            onNode(hasText("Reminders: with a time") and hasRole(Role.Button)).performClick()
            waitFor(hasText("15 minutes before"))
            onNode(hasText("15 minutes before")).performClick()
            waitFor(hasText("Reminders: with a time") and hasText("15 minutes before"))

            assertEquals(listOf(TaskReminderSetting(dayTime = LocalTime(9, 30), minutesBefore = 15)), repository.saved)
        }

    @Test
    fun aFailedSaveGoesBackAndSaysSo() =
        runTest {
            repository.failSaves = true
            val model = TaskReminderSettingViewModel(repository)
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.setting.collect {} }
            val notices = mutableListOf<TaskReminderSettingNotice>()
            val notice = backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { notices += model.notices.first() }

            model.onMinutesBeforeChange(5)

            assertEquals(60, (model.setting.value as LoadState.Content).data.minutesBefore)
            notice.join()
            assertEquals(listOf<TaskReminderSettingNotice>(TaskReminderSettingNotice.SaveFailed), notices)
        }

    @Test
    fun aSaveAnsweredAfterThePanelClosedDoesNotCloseItsNextOpening() =
        runTest {
            val model = TaskReminderSettingViewModel(repository)
            model.onSave(TaskReminderSetting(dayTime = LocalTime(8, 0), minutesBefore = 5))

            val saves = mutableListOf<Boolean>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.saves.collect { saves += it } }

            assertEquals(1, repository.saved.size)
            assertTrue(saves.isEmpty())
        }
}

/** Only the reminder setting; the rest of tasks isn't asked for here. */
private class FakeReminderRepository(
    initial: TaskReminderSetting,
) : TasksRepository {
    private val setting =
        MutableStateFlow<LoadState<TaskReminderSetting>>(LoadState.Content(initial, Instant.parse("2026-12-16T08:00:00Z")))
    val saved = mutableListOf<TaskReminderSetting>()
    var failSaves = false

    override val reminderSetting: Flow<LoadState<TaskReminderSetting>> = setting

    override suspend fun setReminderSetting(setting: TaskReminderSetting): TaskReminderSetting {
        if (failSaves) error("The server refused it")
        saved += setting
        this.setting.value = LoadState.Content(setting, Instant.parse("2026-12-16T08:01:00Z"))
        return setting
    }

    override fun tasks(view: TaskView): Flow<LoadState<TaskList>> = unused()

    override suspend fun loadMoreCompleted() = unused()

    override suspend fun refreshTasks(view: TaskView) = unused()

    override fun task(taskId: String): Flow<LoadState<Task>> = unused()

    override suspend fun refreshTask(taskId: String) = unused()

    override val assignees: Flow<LoadState<List<TaskAssignee>>> get() = unused()

    override suspend fun createTask(task: NewTask): Task = unused()

    override suspend fun changeTask(
        taskId: String,
        changes: TaskChanges,
    ): Task = unused()

    override suspend fun deleteTask(
        taskId: String,
        scope: DeleteScope?,
    ) = unused()

    override suspend fun shareTask(taskId: String): Task = unused()

    override suspend fun markTaskDone(taskId: String): MarkedDone = unused()

    override suspend fun undoTaskDone(taskId: String): UndoneDone = unused()

    override suspend fun approveTask(taskId: String): Task = unused()

    override suspend fun sendBackTask(
        taskId: String,
        reason: String,
    ): Task = unused()

    override suspend fun tickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task = unused()

    override suspend fun untickChecklistStep(
        taskId: String,
        stepId: String,
    ): Task = unused()

    override fun comments(taskId: String): Flow<LoadState<List<Comment>>> = unused()

    override suspend fun refreshComments(taskId: String) = unused()

    override suspend fun addComment(
        taskId: String,
        body: String,
    ) = unused()

    override suspend fun deleteComment(
        taskId: String,
        commentId: String,
    ) = unused()

    private fun unused(): Nothing = error("Not used by the reminder setting")
}
