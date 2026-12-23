package com.nothomealone.tasks.ui.task

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.tasks_task_delete_confirm
import com.nothomealone.resources.tasks_task_mobile_delete_series
import com.nothomealone.resources.tasks_task_mobile_delete_series_text
import com.nothomealone.resources.tasks_task_mobile_delete_text
import com.nothomealone.resources.tasks_task_mobile_delete_text_private
import com.nothomealone.resources.tasks_task_mobile_delete_this
import com.nothomealone.resources.tasks_task_mobile_delete_title
import com.nothomealone.resources.tasks_task_mobile_send_back_confirm
import com.nothomealone.resources.tasks_task_mobile_send_back_count
import com.nothomealone.resources.tasks_task_mobile_send_back_example
import com.nothomealone.resources.tasks_task_mobile_send_back_label
import com.nothomealone.resources.tasks_task_mobile_send_back_text
import com.nothomealone.resources.tasks_task_mobile_send_back_text_no_points
import com.nothomealone.resources.tasks_task_mobile_send_back_title
import com.nothomealone.resources.tasks_task_send_back_reason_required
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.SENT_BACK_REASON_MAX_LENGTH
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.ui.SendBackOutcome
import com.nothomealone.tasks.ui.actionErrorText
import com.nothomealone.tasks.ui.memberName
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.questionPanel
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** Deleting can't be undone, so it asks first: of a repeating task, this one only or the whole series (design 11.12). */
@Composable
internal fun taskDeletePanel(
    task: Task,
    busy: Boolean,
    onDelete: (DeleteScope?) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.tasks_task_mobile_delete_title, task.title)
    if (task.repeat == null) {
        val text = if (task.private) Res.string.tasks_task_mobile_delete_text_private else Res.string.tasks_task_mobile_delete_text
        return questionPanel(
            key = "task-delete",
            title = title,
            text = stringResource(text),
            act = stringResource(Res.string.tasks_task_delete_confirm),
            onAct = { onDelete(null) },
            onClose = onClose,
            busy = busy,
        )
    }
    return DockPanel(
        key = "task-delete",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_mobile_delete_series),
                onClick = { onDelete(DeleteScope.Series) },
                destructive = true,
                busy = busy,
                choices = listOf(DockChoice(stringResource(Res.string.tasks_task_mobile_delete_this)) { onDelete(DeleteScope.This) }),
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.tasks_task_mobile_delete_series_text))
    }
}

/**
 * Asks why [task] goes back (design 9.4): up to 200 characters, then [onSend]. A blank reason says it is needed; a
 * failure says why and keeps the panel open, with what was typed. [onSent] follows once it was sent, or decided elsewhere first.
 */
@Composable
internal fun sendBackPanel(
    task: Task,
    uiState: TaskUiState,
    onSend: suspend (String) -> SendBackOutcome,
    onSent: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val scope = rememberCoroutineScope()
    val currentOnSent by rememberUpdatedState(onSent)
    val reason = rememberTextFieldState()
    var checked by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<Exception?>(null) }
    val send = {
        checked = true
        if (reason.text.isNotBlank() && !sending) {
            sending = true
            failure = null
            scope.launch {
                when (val outcome = onSend(reason.text.toString())) {
                    SendBackOutcome.Done -> currentOnSent()
                    SendBackOutcome.Busy -> Unit
                    is SendBackOutcome.Failed -> failure = outcome.cause
                }
                sending = false
            }
        }
    }
    val title = stringResource(Res.string.tasks_task_mobile_send_back_title, task.title)
    return DockPanel(
        key = "task-send-back",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = reason.text.isNotBlank() && !sending,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_mobile_send_back_confirm),
                icon = Res.drawable.ic_undo_2,
                onClick = { send() },
                busy = sending,
                modifier = Modifier.testTag("task-send-back-confirm"),
            )
        },
    ) {
        val pointsWait = uiState.viewer.showsPoints && task.points > 0
        val text = if (pointsWait) Res.string.tasks_task_mobile_send_back_text else Res.string.tasks_task_mobile_send_back_text_no_points
        PanelTitle(title)
        PanelText(stringResource(text, greetingName(memberName(task.doneBy ?: task.assigneeId.orEmpty(), uiState.members))))
        val label = stringResource(Res.string.tasks_task_mobile_send_back_label)
        val max = SENT_BACK_REASON_MAX_LENGTH.toString()
        PanelLabel(label, value = stringResource(Res.string.tasks_task_mobile_send_back_count, reason.text.length.toString(), max))
        PanelTextField(
            state = reason,
            label = label,
            placeholder = stringResource(Res.string.tasks_task_mobile_send_back_example),
            maxLength = SENT_BACK_REASON_MAX_LENGTH,
            focusOnOpen = true,
            modifier = Modifier.testTag("task-send-back-reason"),
        )
        if (checked && reason.text.isBlank()) PanelError(stringResource(Res.string.tasks_task_send_back_reason_required))
        failure?.let { PanelError(stringResource(actionErrorText(it))) }
    }
}
