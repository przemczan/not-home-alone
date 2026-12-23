package com.nothomealone.tasks

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.states.OfflineState
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.TasksScreen
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.reminders.TaskReminderSettingViewModel
import com.nothomealone.tasks.ui.task.TaskViewModel
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import org.koin.compose.KoinIsolatedContext
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.koinApplication
import org.koin.dsl.module

/** The whole Tasks screen over [repository] as [viewer], with the panels it opens made by Koin as in the app. */
internal class TasksScreenHost(
    repository: FakeTasksRepository,
    viewer: TaskViewer = TasksStates.parent,
    network: FakeNetworkMonitor = FakeNetworkMonitor(),
    private val linkedTaskId: String? = null,
) {
    /** The routes the screen pushed. */
    val pushed = mutableListOf<Any>()

    /** How often the task a link opened closed, which goes back to where the link was. */
    var linkedClosed = 0
        private set

    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun push(route: Any) {
                pushed += route
            }
        }
    private val members = FakeMembersRepository(TasksStates.members)
    private val viewModel =
        TasksViewModel(repository, members, flowOf(viewer), flowOf(TasksStates.zone), TasksStates.clock, OfflineState(network))
    private val koin =
        koinApplication {
            modules(
                module {
                    single { fakeItemActionRouter(chatOn = false) }
                    viewModel { params -> TaskViewModel(params.get(), repository, members, flowOf(viewer)) }
                    viewModel { TaskReminderSettingViewModel(repository) }
                },
            )
        }

    @Composable
    fun Content() =
        CalendarStates.Host {
            KoinIsolatedContext(koin) {
                TasksScreen(
                    navigator = navigator,
                    linkedTaskId = linkedTaskId,
                    onLinkedTaskClosed = { linkedClosed++ },
                    viewModel = viewModel,
                )
            }
        }
}

/** Draws [host] and waits for its dock. */
@OptIn(ExperimentalTestApi::class)
internal fun ComposeUiTest.show(host: TasksScreenHost): TasksScreenHost {
    setContent { host.Content() }
    waitFor(hasContentDescription("More options"))
    waitForIdle()
    return host
}
