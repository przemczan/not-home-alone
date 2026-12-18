package com.nothomealone.tasks.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_sparkles
import com.nothomealone.resources.tasks_statuses_waiting_for_approval
import com.nothomealone.resources.tasks_task_close
import com.nothomealone.resources.tasks_task_mobile_points_added
import com.nothomealone.resources.tasks_task_mobile_points_on_approval
import com.nothomealone.resources.tasks_task_mobile_well_done
import com.nothomealone.resources.tasks_task_mobile_well_done_no_name
import com.nothomealone.resources.tasks_task_mobile_you_finished
import com.nothomealone.resources.tasks_task_points
import com.nothomealone.resources.tasks_task_undo
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 9.7: the Done! sheet a Child sees once they ticked a task with points, opened as it is composed, with
 * [WellDoneSheetContent]. [onDismiss] follows once it closed, however it was.
 */
@Composable
internal fun WellDoneSheet(
    task: Task,
    name: String?,
    offersUndo: Boolean,
    onUndo: () -> Unit,
    onDismiss: () -> Unit,
) {
    val state = rememberBottomSheetState()
    LaunchedEffect(state) { state.show() }
    WellDoneSheetContent(state = state, task = task, name = name, offersUndo = offersUndo, onUndo = onUndo, onDismiss = onDismiss)
}

/**
 * What a Child earned with [task], as the server answered it, in the sheet [state] moves: "Well done, Ola!", the
 * task, its points, and while it waits for a Parent that the points come once approved; a task already done says
 * the points were added. Close, and Undo while [offersUndo], close it; the sparkles grow in unless the phone asks
 * for reduced motion.
 */
@Composable
internal fun WellDoneSheetContent(
    state: BottomSheetState,
    task: Task,
    name: String?,
    offersUndo: Boolean,
    onUndo: () -> Unit,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val colors = NhaTheme.colors
    val waiting = task.status == TaskStatus.WaitingForApproval
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        modifier = Modifier.testTag("task-well-done"),
        footer = {
            Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Button(
                    text = stringResource(Res.string.tasks_task_close),
                    onClick = { scope.launch { state.hide() } },
                    modifier = Modifier.fillMaxWidth(),
                )
                if (offersUndo) {
                    Button(
                        text = stringResource(Res.string.tasks_task_undo),
                        onClick = {
                            onUndo()
                            scope.launch { state.hide() }
                        },
                        variant = ButtonVariant.Ghost,
                        modifier = Modifier.fillMaxWidth().testTag("task-well-done-undo"),
                    )
                }
            }
        },
    ) {
        Column(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .padding(start = NhaSpacing.space5, end = NhaSpacing.space5, top = NhaSpacing.space3, bottom = NhaSpacing.space2),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Sparkles()
            Text(
                text =
                    if (name == null) {
                        stringResource(Res.string.tasks_task_mobile_well_done_no_name)
                    } else {
                        stringResource(Res.string.tasks_task_mobile_well_done, name)
                    },
                style = NhaTheme.typography.pageTitle,
                color = colors.foreground,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = stringResource(Res.string.tasks_task_mobile_you_finished, task.title),
                style = NhaTheme.typography.body,
                color = colors.mutedForeground,
                textAlign = TextAlign.Center,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                Icon(icon = Res.drawable.ic_coins, contentDescription = null, size = NhaSpacing.space5, tint = colors.brandSubtleForeground)
                Text(
                    text =
                        if (waiting) {
                            pluralStringResource(Res.plurals.tasks_task_points, task.points, task.points.toString())
                        } else {
                            pluralStringResource(Res.plurals.tasks_task_mobile_points_added, task.points, task.points.toString())
                        },
                    style = NhaTheme.typography.sectionTitle,
                    color = colors.foreground,
                )
            }
            if (waiting) {
                Alert(
                    title = stringResource(Res.string.tasks_statuses_waiting_for_approval),
                    text = stringResource(Res.string.tasks_task_mobile_points_on_approval),
                    icon = Res.drawable.ic_clock,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** The sparkles on their accent disc, growing in as the sheet opens, unless the phone asks for reduced motion. */
@Composable
private fun Sparkles() {
    val reduced = NhaTheme.reducedMotion
    val grow = remember { Animatable(if (reduced) 1f else SPARKLES_START) }
    LaunchedEffect(reduced) {
        if (reduced) grow.snapTo(1f) else grow.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
    }
    Box(
        modifier =
            Modifier
                .size(SPARKLES_SIZE)
                .scale(grow.value)
                .background(NhaTheme.colors.brandSubtle, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon = Res.drawable.ic_sparkles,
            contentDescription = null,
            size = NhaSpacing.space10,
            tint = NhaTheme.colors.brandSubtleForeground,
        )
    }
}

private val SPARKLES_SIZE = 96.dp
private const val SPARKLES_START = 0.6f
