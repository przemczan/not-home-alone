package com.nothomealone.tasks.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.tasks_task_approve
import com.nothomealone.resources.tasks_task_cancel
import com.nothomealone.resources.tasks_task_mobile_done_by_waiting
import com.nothomealone.resources.tasks_task_send_back
import com.nothomealone.resources.tasks_task_send_back_body
import com.nothomealone.resources.tasks_task_send_back_body_no_points
import com.nothomealone.resources.tasks_task_send_back_confirm
import com.nothomealone.resources.tasks_task_send_back_reason
import com.nothomealone.resources.tasks_task_send_back_reason_hint
import com.nothomealone.resources.tasks_task_send_back_reason_required
import com.nothomealone.resources.tasks_task_send_back_title
import com.nothomealone.shell.memberColor
import com.nothomealone.tasks.data.SENT_BACK_REASON_MAX_LENGTH
import com.nothomealone.tasks.data.Task
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/*
 * A Parent's approval (design 9.4), as the web's ApprovalCard and SendBackDialog: the tasks waiting for it as
 * cards, and the sheet asking why a task goes back.
 */

/** The All view filtered to [tasks], the ones waiting for approval, each a [WaitingCard] under the last. */
@Composable
internal fun WaitingTasks(
    tasks: List<Task>,
    uiState: TasksUiState,
    actions: TasksScreenActions,
    bottomRoom: Dp,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag("tasks-waiting"),
        contentPadding =
            PaddingValues(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = bottomRoom),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        items(tasks, key = { it.id }) { task ->
            WaitingCard(
                task = task,
                uiState = uiState,
                onApprove = { actions.onApprove(task) },
                onSendBack = { actions.onSendBack(task) },
            )
        }
    }
}

/**
 * A task waiting for a Parent's approval: who marked it done, their avatar, and when; while Rewards is on, the
 * points approving adds. Send back and Approve at its foot, which wait while the server decides it.
 */
@Composable
internal fun WaitingCard(
    task: Task,
    uiState: TasksUiState,
    onApprove: () -> Unit,
    onSendBack: () -> Unit,
) {
    val colors = NhaTheme.colors
    val doneBy = task.doneBy
    val member: Member? = doneBy?.let { uiState.members[it] }
    val deciding = task.id in uiState.deciding
    Card(modifier = Modifier.fillMaxWidth().testTag("task-waiting-${task.id}")) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
                if (member != null) {
                    Avatar(name = member.displayName, color = memberColor(member.colour), size = AvatarSize.Md, photoUrl = member.avatarUrl)
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                    Text(
                        text = task.title,
                        style = NhaTheme.typography.cardTitle,
                        color = colors.foreground,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (doneBy != null) {
                        Text(
                            text = stringResource(Res.string.tasks_task_mobile_done_by_waiting, memberName(doneBy, uiState.members)),
                            style = NhaTheme.typography.bodySm,
                            color = colors.mutedForeground,
                        )
                    }
                }
            }
            val showsPoints = uiState.viewer.showsPoints && task.points > 0
            val doneAt = uiState.today?.let { today -> doneAtText(task, uiState.zone, today) }
            if (showsPoints || doneAt != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                    if (showsPoints) PointsBadge(taskId = task.id, points = task.points, accent = true)
                    doneAt?.let {
                        Text(
                            text = it.resolve(),
                            style = NhaTheme.typography.bodySm,
                            color = colors.subtleForeground,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    text = stringResource(Res.string.tasks_task_send_back),
                    onClick = onSendBack,
                    variant = ButtonVariant.Secondary,
                    enabled = !deciding,
                    modifier = Modifier.testTag("task-send-back-${task.id}"),
                )
                Button(
                    text = stringResource(Res.string.tasks_task_approve),
                    onClick = onApprove,
                    leadingIcon = Res.drawable.ic_check,
                    loading = deciding,
                    modifier = Modifier.testTag("task-approve-${task.id}"),
                )
            }
        }
    }
}

/**
 * Design 9.4's sheet asking why [task] goes back, opened as it is composed: the reason, 1 to 200 characters once
 * trimmed, then [onSend]. A blank reason says it is needed; a failure says why and keeps the sheet open, with what
 * was typed. Sent, or decided elsewhere first, the sheet closes, and [onDismiss] follows once it closed.
 */
@Composable
internal fun SendBackSheet(
    task: Task,
    showsPoints: Boolean,
    onSend: suspend (String) -> SendBackOutcome,
    onDismiss: () -> Unit,
) {
    val state = rememberBottomSheetState()
    LaunchedEffect(state) { state.show() }
    SendBackSheetContent(state = state, task = task, showsPoints = showsPoints, onSend = onSend, onDismiss = onDismiss)
}

@Composable
internal fun SendBackSheetContent(
    state: BottomSheetState,
    task: Task,
    showsPoints: Boolean,
    onSend: suspend (String) -> SendBackOutcome,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val reason = rememberTextFieldState()
    var checked by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<Exception?>(null) }
    val missing = reason.text.isBlank()
    val send = {
        checked = true
        if (!missing && !sending) {
            sending = true
            failure = null
            scope.launch {
                when (val outcome = onSend(reason.text.toString())) {
                    SendBackOutcome.Done -> state.hide()
                    SendBackOutcome.Busy -> Unit
                    is SendBackOutcome.Failed -> failure = outcome.cause
                }
                sending = false
            }
        }
    }
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        title = stringResource(Res.string.tasks_task_send_back_title),
        modifier = Modifier.testTag("task-send-back-sheet"),
        footer = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    text = stringResource(Res.string.tasks_task_cancel),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Ghost,
                )
                Button(
                    text = stringResource(Res.string.tasks_task_send_back_confirm),
                    onClick = send,
                    loading = sending,
                    modifier = Modifier.testTag("task-send-back-confirm"),
                )
            }
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Text(
                text =
                    stringResource(
                        if (showsPoints &&
                            task.points > 0
                        ) {
                            Res.string.tasks_task_send_back_body
                        } else {
                            Res.string.tasks_task_send_back_body_no_points
                        },
                        task.title,
                    ),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.mutedForeground,
            )
            failure?.let { Alert(text = stringResource(actionErrorText(it)), variant = AlertVariant.Danger) }
            Field(
                label = stringResource(Res.string.tasks_task_send_back_reason),
                hint = stringResource(Res.string.tasks_task_send_back_reason_hint, SENT_BACK_REASON_MAX_LENGTH.toString()),
                error = if (checked && missing) stringResource(Res.string.tasks_task_send_back_reason_required) else null,
            ) { control ->
                Input(
                    state = reason,
                    field = control,
                    singleLine = false,
                    inputTransformation = InputTransformation.maxLength(SENT_BACK_REASON_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier.testTag("task-send-back-reason"),
                )
            }
        }
    }
}
