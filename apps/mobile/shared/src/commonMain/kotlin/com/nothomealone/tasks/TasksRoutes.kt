package com.nothomealone.tasks

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.ui.TasksFilter
import com.nothomealone.tasks.ui.TasksScreen
import kotlinx.serialization.Serializable

/** Design 9.1, the Tasks screen, opened from More. */
@Serializable
data object TasksRoute

/** The family's tasks, pushed from Rewards: the Tasks screen opened on Everyone, where a Parent gives tasks points. */
@Serializable
data object EveryonesTasksRoute

/**
 * One task, as a link opens it (`/tasks/<id>`): the Tasks screen with the task's panel (design 9.2) open;
 * closing it goes back to where the link was.
 */
@Serializable
data class TaskRoute(
    val taskId: String,
)

/** Adds Tasks' screens to the shell's graph, its root among them. */
fun NavGraphBuilder.tasksGraph(navigator: ShellNavigator) {
    composable<TasksRoute> { TasksScreen(navigator = navigator) }
    composable<EveryonesTasksRoute> {
        TasksScreen(navigator = navigator, startsOn = TasksFilter.Everyone)
    }
    composable<TaskRoute> { entry ->
        TasksScreen(
            navigator = navigator,
            linkedTaskId = entry.toRoute<TaskRoute>().taskId,
            onLinkedTaskClosed = navigator::back,
        )
    }
}
