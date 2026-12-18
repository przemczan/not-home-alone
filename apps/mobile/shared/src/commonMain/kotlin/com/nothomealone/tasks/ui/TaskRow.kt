package com.nothomealone.tasks.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.tasks_statuses_waiting_for_approval
import com.nothomealone.resources.tasks_task_anyone
import com.nothomealone.resources.tasks_task_checklist_progress
import com.nothomealone.resources.tasks_task_done_by
import com.nothomealone.resources.tasks_task_mark_done
import com.nothomealone.resources.tasks_task_private
import com.nothomealone.resources.tasks_task_repeat_label
import com.nothomealone.resources.tasks_task_unknown_member
import com.nothomealone.shell.memberColor
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/** The test tag of [taskId]'s row. */
fun taskRowTag(taskId: String): String = "task-row-$taskId"

/**
 * A task in a list (design 9.1): the round tick, the title, struck through once done, and under it when it is
 * due (overdue in the danger colour), "Waiting for approval" while it waits, or who did it once done, then its
 * steps, a repeat mark and the lock of a private task; at its end [pointsSlot] and whom it is given to, their
 * avatar or Anyone. The tick marks an open task done while [mayTick], and opens a done one again; swiping the row
 * right ticks it too, as TalkBack's "Mark done" does. The rest of the row calls [onOpen]. A [tall] row, as a
 * Child's My tasks shows them (design 9.7), is 72 dp high with the title in the card title's size, and no avatar.
 */
@Composable
fun TaskRow(
    task: Task,
    today: LocalDate,
    members: Map<String, Member>,
    mayTick: Boolean,
    onTick: (Boolean) -> Unit,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    tall: Boolean = false,
    pointsSlot: @Composable () -> Unit = {},
) {
    val open = task.status == TaskStatus.Open
    val markDoneLabel = stringResource(Res.string.tasks_task_mark_done)
    val swipes = open && mayTick
    val actions = if (swipes) listOf(CustomAccessibilityAction(markDoneLabel) { onTick(true).let { true } }) else emptyList()
    SwipeToMarkDone(
        enabled = swipes,
        onMarkDone = { onTick(true) },
        modifier = modifier.testTag(taskRowTag(task.id)).semantics { customActions = actions },
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().background(NhaTheme.colors.background).padding(start = NhaSpacing.space1),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(
                checked = !open,
                onCheckedChange = onTick,
                label = task.title,
                shape = CheckboxShape.Round,
                enabled = mayTick,
                showLabel = false,
                modifier = Modifier.testTag("task-tick-${task.id}"),
            )
            TaskRowButton(onClick = onOpen, minHeight = if (tall) TALL_ROW_HEIGHT else NhaSpacing.space16, modifier = Modifier.weight(1f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
                    TaskRowText(task = task, today = today, members = members, tall = tall, modifier = Modifier.weight(1f))
                    pointsSlot()
                    // A Child's own tasks are all theirs, so a tall row names nobody.
                    if (!tall) AssigneeMark(assigneeId = task.assigneeId, members = members, size = AvatarSize.Xs)
                }
            }
        }
    }
}

@Composable
private fun TaskRowText(
    task: Task,
    today: LocalDate,
    members: Map<String, Member>,
    tall: Boolean,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val done = task.status == TaskStatus.Done
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
        Text(
            text = task.title,
            style = if (tall) NhaTheme.typography.cardTitle else NhaTheme.typography.body.copy(fontWeight = FontWeight.W500),
            color = if (done) colors.subtleForeground else colors.foreground,
            textDecoration = if (done) TextDecoration.LineThrough else null,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.CenterVertically) {
            StatusLine(task = task, today = today, members = members, modifier = Modifier.weight(1f, fill = false))
            if (task.repeat != null) {
                MarkIcon(Res.drawable.ic_repeat, stringResource(Res.string.tasks_task_repeat_label))
            }
            if (task.private) {
                MarkIcon(Res.drawable.ic_lock, stringResource(Res.string.tasks_task_private))
            }
        }
    }
}

/**
 * The line under the title: "Waiting for approval" while a Parent's approval is due, "Done by Anna" once done,
 * else when it is due, then how many of its steps are ticked.
 */
@Composable
private fun StatusLine(
    task: Task,
    today: LocalDate,
    members: Map<String, Member>,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val (text, color) =
        when (task.status) {
            TaskStatus.WaitingForApproval -> {
                stringResource(Res.string.tasks_statuses_waiting_for_approval) to colors.warningForeground
            }

            TaskStatus.Done -> {
                val name = task.doneBy?.let { memberName(it, members) }
                (name?.let { stringResource(Res.string.tasks_task_done_by, it) } ?: "") to colors.mutedForeground
            }

            TaskStatus.Open -> {
                val due = rowDue(task, today)
                val ticked = task.checklist.count { it.ticked }
                val progress =
                    if (task.checklist.isEmpty()) {
                        null
                    } else {
                        stringResource(Res.string.tasks_task_checklist_progress, ticked.toString(), task.checklist.size.toString())
                    }
                listOfNotNull(due?.text?.resolve(), progress).joinToString(" · ") to
                    if (due?.overdue == true) colors.destructiveText else colors.mutedForeground
            }
        }
    if (text.isNotEmpty()) {
        Text(
            text = text,
            style = NhaTheme.typography.bodySm,
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = modifier,
        )
    }
}

@Composable
private fun MarkIcon(
    icon: DrawableResource,
    description: String,
) {
    Icon(
        icon = icon,
        contentDescription = description,
        size = NhaSpacing.space4,
        tint = NhaTheme.colors.mutedForeground,
    )
}

/** A member's name as the tasks show it; one no longer in the family says so. */
@Composable
internal fun memberName(
    memberId: String,
    members: Map<String, Member>,
): String = members[memberId]?.displayName ?: stringResource(Res.string.tasks_task_unknown_member)

/**
 * Whom a task is given to, as a picture: their avatar in their colour, or for Anyone a round tile with people,
 * named "Anyone". A member not loaded yet shows nothing.
 */
@Composable
internal fun AssigneeMark(
    assigneeId: String?,
    members: Map<String, Member>,
    size: AvatarSize,
    modifier: Modifier = Modifier,
) {
    if (assigneeId == null) {
        val anyone = stringResource(Res.string.tasks_task_anyone)
        val colors = NhaTheme.colors
        Box(
            modifier =
                modifier
                    .size(if (size == AvatarSize.Xs) NhaSpacing.space6 else NhaSpacing.space8)
                    .background(colors.neutralSubtle, CircleShape)
                    .border(NhaBorderWidth.borderWidth, colors.neutralBorder, CircleShape)
                    .semantics { contentDescription = anyone },
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon = Res.drawable.ic_users, contentDescription = null, size = NhaSpacing.space4, tint = colors.mutedForeground)
        }
        return
    }
    val member = members[assigneeId] ?: return
    Avatar(name = member.displayName, color = memberColor(member.colour), size = size, photoUrl = member.avatarUrl, modifier = modifier)
}

/** The row's part after the tick: a button that shades while pressed, as a ListRow's. */
@Composable
private fun TaskRowButton(
    onClick: () -> Unit,
    minHeight: Dp,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding =
            PaddingValues(start = NhaSpacing.space2, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
        modifier =
            modifier
                .heightIn(min = minHeight)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) NhaTheme.colors.accentPressed else Color.Transparent),
    ) {
        content()
    }
}

/** Drags the row right; let go past the threshold, it marks the task done and slides back. */
@Composable
private fun SwipeToMarkDone(
    enabled: Boolean,
    onMarkDone: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val offset = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val threshold = with(LocalDensity.current) { SWIPE_THRESHOLD.toPx() }
    val currentOnMarkDone by rememberUpdatedState(onMarkDone)
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.successSubtle)
                .draggable(
                    // Only to the right, as the web's Done.
                    state = rememberDraggableState { delta -> scope.launch { offset.snapTo((offset.value + delta).coerceAtLeast(0f)) } },
                    orientation = Orientation.Horizontal,
                    enabled = enabled,
                    onDragStopped = {
                        if (offset.value >= threshold) currentOnMarkDone()
                        offset.animateTo(0f)
                    },
                ).offset { IntOffset(offset.value.roundToInt(), 0) },
    ) {
        content()
    }
}

private val SWIPE_THRESHOLD = 96.dp
private val TALL_ROW_HEIGHT = 72.dp
