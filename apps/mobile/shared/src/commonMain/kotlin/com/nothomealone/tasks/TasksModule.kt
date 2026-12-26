package com.nothomealone.tasks

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.tasks_name
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.data.ApiTasksRepository
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.TasksQueries
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.data.taskViewerOf
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.comments.TaskCommentsViewModel
import com.nothomealone.tasks.ui.familyToday
import com.nothomealone.tasks.ui.form.TaskFormViewModel
import com.nothomealone.tasks.ui.justsayit.TaskSuggestionSlot
import com.nothomealone.tasks.ui.reminders.TaskReminderSettingViewModel
import com.nothomealone.tasks.ui.reminders.TasksNotificationSettings
import com.nothomealone.tasks.ui.task.TaskViewModel
import com.nothomealone.tasks.ui.today.TasksTodayAdding
import com.nothomealone.tasks.ui.today.TasksTodaySection
import com.nothomealone.tasks.ui.today.TasksTodayViewModel
import com.nothomealone.tasks.ui.today.dueTodayOf
import com.nothomealone.time.familyTimeZone
import com.nothomealone.time.familyTimeZoneNow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.datetime.TimeZone
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.module.dsl.viewModelOf
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module
import kotlin.time.Clock

/** Tasks' live event types (packages/contracts/src/tasks/events.ts). */
object TasksEvents {
    const val TASK_CREATED = "tasks.task-created"
    const val TASK_CHANGED = "tasks.task-changed"
    const val TASK_DONE = "tasks.task-done"
    const val TASK_UNDONE = "tasks.task-undone"
    const val TASK_DELETED = "tasks.task-deleted"
    const val TASK_SHOWN = "tasks.task-shown"
    const val TASK_STATUS_CHANGED = "tasks.task-status-changed"
    const val COMMENT_ADDED = "tasks.comment-added"
    const val COMMENT_DELETED = "tasks.comment-deleted"
}

/**
 * Tasks in the shell: a tile of More with how many of the member's tasks are due today or overdue,
 * which also puts the dot on More; its screens; its part of Today and adding to it from there; its reminder setting in
 * Settings › Notifications; and what each live event loads again. A task's change can move it between every view,
 * so each one loads again every view and every task shown; the count and Today read the All view, so they move
 * with it.
 */
class TasksModuleEntry(
    repository: TasksRepository,
    viewer: Flow<TaskViewer>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
) : ModuleEntry {
    override val key: String = ModuleKeys.TASKS

    override val tab: ModuleTab =
        ModuleTab(
            Res.string.tasks_name,
            Res.drawable.ic_square_check,
            TabPlace.More,
            order = 1,
        )

    override val rootRoute: Any = TasksRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = tasksGraph(navigator)

    // Made once, as the bar collects it again whenever it gets a new flow.
    override val unreadCount: Flow<Int> =
        dueTodayOf(repository.tasks(TaskView.All).map { loaded -> loaded.mapContent { it.tasks } }, viewer, familyToday(familyZone, clock))
            .map { (it as? LoadState.Content)?.data?.size ?: 0 }
            .distinctUntilChanged()

    override val todaySection: TodaySection = TasksTodaySection

    override val todayAdding: TodayAdding = TasksTodayAdding

    override val notificationSettings: NotificationSettingsSection = TasksNotificationSettings { koinViewModel() }

    override val invalidations: Map<String, Set<String>> =
        listOf(
            TasksEvents.TASK_CREATED,
            TasksEvents.TASK_CHANGED,
            TasksEvents.TASK_DONE,
            TasksEvents.TASK_UNDONE,
            TasksEvents.TASK_DELETED,
            TasksEvents.TASK_SHOWN,
            TasksEvents.TASK_STATUS_CHANGED,
        ).associateWith { setOf(TasksQueries.TASKS, TasksQueries.TASK) } +
            listOf(TasksEvents.COMMENT_ADDED, TasksEvents.COMMENT_DELETED).associateWith { setOf(TasksQueries.COMMENTS) } +
            mapOf(
                LiveProtocol.MODULE_SWITCHED to setOf(TasksQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(TasksQueries.ROOT),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /**
     * `/tasks/<id>` opens the task's panel over the list; any other tasks page opens the list, `/tasks/new` too, whose
     * form New task opens from there. As on the web, `new`, `points` and `rewards` are never read as a task's id.
     */
    override fun routeForLink(link: AppLink): Any? =
        link
            .segmentsAfter(webPath)
            .singleOrNull()
            ?.takeIf { it != NEW_TASK_PAGE && movedTo(link) == null }
            ?.let(::TaskRoute)

    /** The points and rewards moved to their own module (docs/rewards/spec.md): their old paths lead there. */
    override fun movedTo(link: AppLink): String? =
        when (link.segmentsAfter(webPath)) {
            listOf(POINTS_PAGE) -> "/${ModuleKeys.REWARDS}/$POINTS_PAGE"
            listOf(ModuleKeys.REWARDS) -> "/${ModuleKeys.REWARDS}"
            else -> null
        }

    private companion object {
        /** The web's new task page, `/tasks/new`. */
        const val NEW_TASK_PAGE = "new"
        const val POINTS_PAGE = "points"
    }
}

val tasksModule: Module =
    module {
        single { TasksModuleEntry(get(), taskViewer(), familyTimeZone(), get()) } bind ModuleEntry::class
        single<TasksRepository> { ApiTasksRepository(get(), get()) }
        single { TaskSuggestionSlot(get(), get(), taskViewer(), familyTimeZone(), get()) } bind SuggestionSlot::class
        viewModelOf(::TaskReminderSettingViewModel)
        // The list, Today's part, a task's panel by its id and its comments by its id; today is the family's.
        viewModel { TasksViewModel(get(), get(), taskViewer(), familyTimeZone(), get(), get()) }
        viewModel { TasksTodayViewModel(get(), get(), taskViewer(), familyTimeZone(), get()) }
        viewModel { params -> TaskViewModel(params.get(), get(), get(), taskViewer()) }
        viewModel { params -> TaskCommentsViewModel(params.get(), get(), get(), taskViewer()) }
        // The form, by its request; dates are the family's wall clock, the phone's while the family has none.
        viewModel { params -> TaskFormViewModel(params.get(), get(), get(), taskViewer(), familyTimeZoneNow().id, get()) }
    }

internal fun Scope.taskViewer(): Flow<TaskViewer> =
    taskViewerOf(
        get<AuthRepository>().session,
        get<EnabledModules>().permissionOnceKnown(ModuleKeys.TASKS),
        get<EnabledModules>().permissionOnceKnown(ModuleKeys.REWARDS).map { it != null }.distinctUntilChanged(),
    )
