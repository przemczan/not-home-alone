package com.nothomealone.chat.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.ui.components.MessageAttachments
import com.nothomealone.chat.ui.components.MessageBubble
import com.nothomealone.chat.ui.components.QuickReactions
import com.nothomealone.chat.ui.components.ReactionPicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_dialog_cancel
import com.nothomealone.resources.chat_messages_copy
import com.nothomealone.resources.chat_messages_delete
import com.nothomealone.resources.chat_messages_delete_body
import com.nothomealone.resources.chat_messages_delete_confirm
import com.nothomealone.resources.chat_messages_delete_title
import com.nothomealone.resources.chat_messages_edit
import com.nothomealone.resources.chat_messages_menu
import com.nothomealone.resources.chat_messages_pin
import com.nothomealone.resources.chat_messages_reply
import com.nothomealone.resources.chat_messages_unpin
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_reply
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.BottomSheetSurface
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/** What a message's actions do: the screen wires them to [ConversationViewModel]; tests pass only those they follow. */
internal class MessageActions(
    val onReply: (Message) -> Unit = {},
    val onCopy: (Message) -> Unit = {},
    val onTogglePin: (Message) -> Unit = {},
    val onEdit: (Message) -> Unit = {},
    val onDelete: (Message) -> Unit = {},
    val onToggleReaction: (Message, emoji: String) -> Unit = { _, _ -> },
)

/** A long-pressed message, and where its row starts in the root's pixels, where its copy is lifted from. */
internal class LiftedMessage(
    val message: Message,
    val top: Float,
)

/** The lifted message, the reaction picker it leads to and the delete question. Made with [rememberMessageActionsState]. */
@Stable
internal class MessageActionsState(
    private val scope: CoroutineScope,
    val pickerSheet: BottomSheetState,
) {
    var lifted: LiftedMessage? by mutableStateOf(null)
        private set

    /** The message the reaction picker gives to, kept after the lift ends. */
    var picking: Message? by mutableStateOf(null)
        private set

    /** The message "Delete this message?" asks about. */
    var deleting: Message? by mutableStateOf(null)

    fun lift(
        message: Message,
        top: Float,
    ) {
        lifted = LiftedMessage(message, top)
    }

    fun close() {
        lifted = null
    }

    /** The quick reactions' More: the lift gives way to the fuller set. */
    fun openPicker() {
        picking = lifted?.message
        lifted = null
        scope.launch { pickerSheet.show() }
    }
}

@Composable
internal fun rememberMessageActionsState(): MessageActionsState {
    val scope = rememberCoroutineScope()
    val pickerSheet = rememberBottomSheetState()
    return remember(scope, pickerSheet) { MessageActionsState(scope, pickerSheet) }
}

/**
 * A long-pressed message's actions (design 7.3): its copy lifted over the dimmed conversation, the
 * quick reactions above it while it may be reacted to, and under it the actions its `can` flags allow:
 * Reply and Edit only while the member may write here ([mayWrite]), Copy for a text, Pin or Unpin, and
 * Delete, which asks first. Back or a tap on the dim closes it; so does any action.
 */
@Composable
internal fun MessageActionsLayer(
    state: MessageActionsState,
    people: MessagePeople,
    timeZone: TimeZone,
    mayWrite: Boolean,
    actions: MessageActions,
) {
    val lifted = state.lifted
    if (lifted != null) LiftOverlay(lifted, state, people, timeZone, mayWrite, actions)
    val picking = state.picking
    ReactionPicker(
        state = state.pickerSheet,
        selected = picking?.let { reactedBy(it, people.viewerId) }.orEmpty(),
        onPick = { emoji -> picking?.let { actions.onToggleReaction(it, emoji) } },
        onDismiss = {},
    )
    val deleting = state.deleting
    Dialog(
        visible = deleting != null,
        title = stringResource(Res.string.chat_messages_delete_title),
        text = stringResource(Res.string.chat_messages_delete_body),
        confirm =
            DialogAction(stringResource(Res.string.chat_messages_delete_confirm)) {
                state.deleting = null
                deleting?.let(actions.onDelete)
            },
        dismiss = DialogAction(stringResource(Res.string.chat_dialog_cancel)) { state.deleting = null },
        destructive = true,
    )
}

@Composable
private fun LiftOverlay(
    lifted: LiftedMessage,
    state: MessageActionsState,
    people: MessagePeople,
    timeZone: TimeZone,
    mayWrite: Boolean,
    actions: MessageActions,
) {
    val message = lifted.message
    val menuLabel = stringResource(Res.string.chat_messages_menu)
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = state::close,
    )
    var originY by remember { mutableFloatStateOf(0f) }
    Box(modifier = Modifier.fillMaxSize().onGloballyPositioned { originY = it.positionInRoot().y }) {
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(NhaTheme.colors.overlay)
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = state::close),
        )
        Column(modifier = Modifier.fillMaxSize()) {
            LiftedPlacement(
                top = lifted.top - originY,
                own = message.authorId == people.viewerId,
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                if (message.can.react && !message.deleted) {
                    QuickReactions(
                        selected = reactedBy(message, people.viewerId),
                        onPick = { emoji ->
                            state.close()
                            actions.onToggleReaction(message, emoji)
                        },
                        onMore = state::openPicker,
                        modifier = Modifier.padding(horizontal = NhaSpacing.space2),
                    )
                }
                LiftedBubble(message, people, timeZone)
            }
            BottomSheetSurface(
                title = null,
                onClose = null,
                modifier = Modifier.semantics { paneTitle = menuLabel },
                bottomInsets = WindowInsets.navigationBars.only(WindowInsetsSides.Bottom),
            ) {
                MessageActionRows(message, mayWrite, state, actions)
            }
        }
    }
}

/** The message's copy, a touch larger as it lifts, or as it is under reduced motion; screen readers have the original. */
@Composable
private fun LiftedBubble(
    message: Message,
    people: MessagePeople,
    timeZone: TimeZone,
) {
    val reducedMotion = NhaTheme.reducedMotion
    val scale = remember { Animatable(1f) }
    LaunchedEffect(reducedMotion) {
        if (!reducedMotion) scale.animateTo(LIFTED_SCALE, tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
    }
    val own = message.authorId == people.viewerId
    MessageBubble(
        message = message,
        author = people.byId[message.authorId],
        viewerId = people.viewerId,
        position = GroupPosition.Single,
        time = clockTime(message.createdAt, timeZone),
        nameOf = people.nameOf,
        onLongPress = {},
        onToggleReaction = {},
        onOpenQuote = {},
        // Its files as the row shows them, so the lifted copy is the same size; it takes no taps of its own.
        attachments =
            if (message.files.isEmpty()) {
                null
            } else {
                { MessageAttachments(files = message.files, saving = emptySet(), onOpenImage = {}, onDownload = {}, onLongPress = {}) }
            },
        modifier =
            Modifier
                .clearAndSetSemantics {}
                .graphicsLayer {
                    scaleX = scale.value
                    scaleY = scale.value
                    transformOrigin = TransformOrigin(if (own) 1f else 0f, 0.5f)
                }.padding(horizontal = NhaSpacing.space3),
    )
}

/**
 * Places the lifted bubble (the last child) where its row was, [top] pixels down, and the quick
 * reactions (the first, when there are two) just above it, on the bubble's side; both move to stay on screen.
 */
@Composable
private fun LiftedPlacement(
    top: Float,
    own: Boolean,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    Layout(content = content, modifier = modifier) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val placeables = measurables.map { it.measure(loose.copy(maxHeight = Constraints.Infinity)) }
        val bubble = placeables.last()
        val reactions = placeables.takeIf { it.size > 1 }?.first()
        val gap = NhaSpacing.space2.roundToPx()
        val above = reactions?.let { it.height + gap } ?: 0
        val bubbleY = top.toInt().coerceAtMost(constraints.maxHeight - bubble.height - gap).coerceAtLeast(above + gap)
        layout(constraints.maxWidth, constraints.maxHeight) {
            reactions?.place(if (own) constraints.maxWidth - reactions.width else 0, bubbleY - above)
            bubble.place(0, bubbleY)
        }
    }
}

@Composable
private fun MessageActionRows(
    message: Message,
    mayWrite: Boolean,
    state: MessageActionsState,
    actions: MessageActions,
) {
    val can = message.can

    fun then(action: () -> Unit): () -> Unit =
        {
            state.close()
            action()
        }
    Column(modifier = Modifier.fillMaxWidth()) {
        if (mayWrite &&
            can.reply
        ) {
            SheetActionRow(
                Res.drawable.ic_reply,
                stringResource(Res.string.chat_messages_reply),
                onClick = then { actions.onReply(message) },
            )
        }
        if (message.text.isNotBlank()) {
            SheetActionRow(
                Res.drawable.ic_copy,
                stringResource(Res.string.chat_messages_copy),
                onClick =
                    then {
                        actions.onCopy(message)
                    },
            )
        }
        if (can.pin) {
            val pinned = message.pinned != null
            SheetActionRow(
                icon = if (pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                title = stringResource(if (pinned) Res.string.chat_messages_unpin else Res.string.chat_messages_pin),
                onClick = then { actions.onTogglePin(message) },
            )
        }
        if (mayWrite &&
            can.edit
        ) {
            SheetActionRow(
                Res.drawable.ic_pencil,
                stringResource(Res.string.chat_messages_edit),
                onClick = then { actions.onEdit(message) },
            )
        }
        if (can.delete) {
            SheetActionRow(
                icon = Res.drawable.ic_trash_2,
                title = stringResource(Res.string.chat_messages_delete),
                destructive = true,
                onClick = then { state.deleting = message },
            )
        }
    }
}

/** The emoji the viewer gave the message, shown selected. */
private fun reactedBy(
    message: Message,
    viewerId: String?,
): Set<String> =
    message.reactions
        .filter { viewerId != null && viewerId in it.memberIds }
        .map { it.emoji }
        .toSet()

private const val LIFTED_SCALE = 1.03f
