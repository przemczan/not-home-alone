package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_party_popper
import com.nothomealone.resources.tasks_task_mobile_back_to_your_tasks
import com.nothomealone.resources.tasks_task_mobile_not_done_yet
import com.nothomealone.resources.tasks_task_mobile_points_now
import com.nothomealone.resources.tasks_task_mobile_points_once_approved
import com.nothomealone.resources.tasks_task_mobile_well_done
import com.nothomealone.resources.tasks_task_mobile_well_done_added
import com.nothomealone.resources.tasks_task_mobile_well_done_no_name
import com.nothomealone.resources.tasks_task_mobile_well_done_waiting
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.ui.counted
import com.nothomealone.tasks.rewards.ui.numberText
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.Flow
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The task a Child just finished whose Done! panel is open on a screen; none while it is closed. */
@Stable
class WellDoneState {
    var shown: TaskNotice.WellDone? by mutableStateOf(null)
        internal set
}

/**
 * The Done! panel (design 9.7) for a screen's dock once a Child ticked a task with points, or null: what they did and
 * earned and, while a Parent has yet to approve it, their points now and then. "It isn't done yet" opens the task again
 * where they may. The task leaves the lists once the panel closed.
 */
@Composable
fun wellDonePanel(
    state: WellDoneState,
    actions: TaskActions,
    members: Map<String, Member>,
    pointsTotals: @Composable () -> Flow<LoadState<List<PointsTotal>>> = { koinInject<RewardsRepository>().pointsTotals },
): DockPanel? {
    val notice = state.shown ?: return null
    return wellDonePanel(
        notice = notice,
        name = notice.task.doneBy?.let { members[it]?.displayName },
        totalNow = pointsTotalOf(notice.task.doneBy, pointsTotals()),
        onNotDone = {
            state.shown = null
            actions.undoDone(notice.task)
        },
        onClose = {
            state.shown = null
            actions.settle(notice.task)
        },
    )
}

/** The member's points as last loaded; null while they aren't known. */
@Composable
private fun pointsTotalOf(
    memberId: String?,
    totals: Flow<LoadState<List<PointsTotal>>>,
): Int? {
    val loaded by totals.collectAsStateWithLifecycle(LoadState.Loading)
    return (loaded as? LoadState.Content)?.data?.find { it.memberId == memberId }?.points
}

/** The Done! panel drawn from [notice], the Child's [name] and their points [totalNow]. */
@Composable
internal fun wellDonePanel(
    notice: TaskNotice.WellDone,
    name: String?,
    totalNow: Int?,
    onNotDone: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val task = notice.task
    val waiting = task.status == TaskStatus.WaitingForApproval
    val title =
        if (name == null) {
            stringResource(Res.string.tasks_task_mobile_well_done_no_name)
        } else {
            stringResource(Res.string.tasks_task_mobile_well_done, greetingName(name))
        }
    return DockPanel(
        key = "task-well-done",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_mobile_back_to_your_tasks),
                onClick = onClose,
                choices =
                    if (notice.offersUndo) {
                        listOf(DockChoice(stringResource(Res.string.tasks_task_mobile_not_done_yet), onNotDone))
                    } else {
                        emptyList()
                    },
                hasCross = false,
                modifier = Modifier.testTag("task-well-done-close"),
            )
        },
    ) {
        val words = if (waiting) Res.plurals.tasks_task_mobile_well_done_waiting else Res.plurals.tasks_task_mobile_well_done_added
        EmptyMessage(
            icon = Res.drawable.ic_party_popper,
            title = title,
            text = pluralStringResource(words, task.points, task.title, task.points.toString()),
            roomAbove = NhaSpacing.space4,
        )
        // Points added at once may not be in the total loaded yet, so only what still waits is counted up.
        if (waiting && totalNow != null) PointsOnceApproved(task, totalNow)
    }
}

/** The member's points now, on the way to what they are once [task] is approved. */
@Composable
private fun PointsOnceApproved(
    task: Task,
    totalNow: Int,
) {
    val then = totalNow + task.points
    PanelLabel(
        text = counted(Res.plurals.tasks_task_mobile_points_now, totalNow),
        value = stringResource(Res.string.tasks_task_mobile_points_once_approved, numberText(then)),
    )
    if (then > 0) Meter(part = totalNow.coerceAtLeast(0), all = then)
}
