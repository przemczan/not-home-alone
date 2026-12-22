package com.nothomealone.tasks

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import com.nothomealone.tasks.ui.TasksScreen
import com.nothomealone.tasks.ui.comments.TaskCommentsScreen
import kotlinx.serialization.Serializable

/** Design 9.1, the Tasks screen, opened from More. */
@Serializable
data object TasksRoute

/**
 * One task, as a link opens it (`/tasks/<id>`): the Tasks screen with the task's sheet (design 9.2) over it;
 * closing the sheet goes back to where the link was.
 */
@Serializable
data class TaskRoute(
    val taskId: String,
)

/** A task's comments (design 9.6), pushed over its sheet. */
@Serializable
data class TaskCommentsRoute(
    val taskId: String,
)

/** Adds Tasks' screens to the shell's graph, its root among them. */
fun NavGraphBuilder.tasksGraph(navigator: ShellNavigator) {
    composable<TasksRoute> { UnmovedMainScreen { TasksScreen(navigator = navigator) } }
    composable<TaskRoute> { entry ->
        TasksScreen(
            navigator = navigator,
            linkedTaskId = entry.toRoute<TaskRoute>().taskId,
            onLinkedTaskClosed = navigator::back,
        )
    }
    composable<TaskCommentsRoute> { entry ->
        TaskCommentsScreen(taskId = entry.toRoute<TaskCommentsRoute>().taskId, onBack = navigator::back)
    }
}
