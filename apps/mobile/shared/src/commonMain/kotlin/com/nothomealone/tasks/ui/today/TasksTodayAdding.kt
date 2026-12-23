package com.nothomealone.tasks.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.tasks_today_mobile_added
import com.nothomealone.resources.tasks_today_mobile_label
import com.nothomealone.resources.tasks_today_mobile_send
import com.nothomealone.resources.tasks_today_mobile_typed
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.ui.form.TaskFormRequest
import com.nothomealone.tasks.ui.form.taskFormPanel
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Adding a task from Today: the new task form, or a typed title as a task for the member themselves. */
object TasksTodayAdding : TodayAdding {
    override val order: Int = 3

    override val label: StringResource = Res.string.tasks_today_mobile_label

    override val icon: DrawableResource = Res.drawable.ic_square_check

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel {
        // Said through TasksTodaySection's notices, as this form is gone before its snackbar is.
        val actions = koinViewModel<TasksTodayViewModel>().actions
        return taskFormPanel(
            request = remember { TaskFormRequest.New() },
            snackbar = snackbar,
            onClose = onClosed,
            onSaved = { task ->
                actions.sayAdded(task)
                onClosed()
            },
        )
    }

    @Composable
    override fun typed(navigator: ShellNavigator): TodayTypedAdding? = typedTask(koinViewModel<TasksTodayViewModel>())
}

/** What a line typed on Today becomes: a task given to the signed-in member; null until they are known. */
@Composable
internal fun typedTask(viewModel: TasksTodayViewModel): TodayTypedAdding? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val memberId = uiState.viewer.memberId ?: return null
    return TodayTypedAdding(
        label = stringResource(Res.string.tasks_today_mobile_typed),
        sendLabel = stringResource(Res.string.tasks_today_mobile_send),
        add = { title -> getString(Res.string.tasks_today_mobile_added, viewModel.addTask(title, memberId).title) },
    )
}
