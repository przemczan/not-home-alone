package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationCan
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_actions_delete
import com.nothomealone.resources.chat_actions_leave
import com.nothomealone.resources.chat_actions_rename
import com.nothomealone.resources.chat_delete_body
import com.nothomealone.resources.chat_delete_confirm
import com.nothomealone.resources.chat_delete_title
import com.nothomealone.resources.chat_dialog_cancel
import com.nothomealone.resources.chat_leave_body
import com.nothomealone.resources.chat_leave_confirm
import com.nothomealone.resources.chat_leave_title
import com.nothomealone.resources.chat_members_add_title
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_user_plus
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What a conversation's actions do: the screen wires them to [ConversationsViewModel]; tests pass only those they follow. */
internal class ConversationActions(
    val onRename: (Conversation, String) -> Unit = { _, _ -> },
    val onAddMembers: (Conversation, List<String>) -> Unit = { _, _ -> },
    val onLeave: (Conversation) -> Unit = {},
    val onDelete: (Conversation) -> Unit = {},
)

/** A question a conversation's action asks first, as it can't be undone. */
internal sealed interface ConversationConfirmation {
    val conversation: Conversation

    data class Leave(
        override val conversation: Conversation,
    ) : ConversationConfirmation

    data class Delete(
        override val conversation: Conversation,
    ) : ConversationConfirmation
}

/** Whose actions are open, and the sheets and dialogs they lead to. Made with [rememberConversationActionsState]. */
@Stable
internal class ConversationActionsState(
    private val scope: CoroutineScope,
    val actionsSheet: BottomSheetState,
    val renameSheet: BottomSheetState,
    val addMembersSheet: BottomSheetState,
) {
    /** The row whose actions the sheet shows, kept after it closes for the sheet it leads to. */
    var row: ConversationRow? by mutableStateOf(null)
        private set

    var confirming: ConversationConfirmation? by mutableStateOf(null)

    /** A long-press on [row]. */
    fun open(row: ConversationRow) {
        this.row = row
        scope.launch { actionsSheet.show() }
    }

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { actionsSheet.hide() }
    }

    /** The actions sheet gives way to [form]'s. */
    fun openForm(form: BottomSheetState) {
        scope.launch {
            actionsSheet.hide()
            form.show()
        }
    }
}

@Composable
internal fun rememberConversationActionsState(): ConversationActionsState {
    val scope = rememberCoroutineScope()
    val actionsSheet = rememberBottomSheetState()
    val renameSheet = rememberBottomSheetState()
    // A checkbox per member: it opens at full height, its Add always in reach.
    val addMembersSheet = rememberBottomSheetState(fullHeight = true)
    return remember(scope, actionsSheet, renameSheet, addMembersSheet) {
        ConversationActionsState(scope, actionsSheet, renameSheet, addMembersSheet)
    }
}

/** Whether the member may do anything with a conversation, so its row's long-press opens its actions. */
internal fun hasConversationActions(can: ConversationCan): Boolean = can.rename || can.addMembers || can.leave || can.delete

/**
 * A conversation's actions in a bottom sheet (design 7.1), each only where the server's `can` flags allow
 * it: Rename, Add members, Leave and Delete. Leaving and deleting ask first in a dialog; renaming and adding
 * members open their own sheets. [others] are those the member may add; those already in it aren't offered.
 */
@Composable
internal fun ConversationActionsLayer(
    state: ConversationActionsState,
    others: List<ChatMember>,
    actions: ConversationActions,
) {
    val row = state.row
    val conversation = row?.conversation
    BottomSheet(state = state.actionsSheet, onDismiss = {}, title = row?.let { conversationTitle(it) }) {
        if (conversation != null) ConversationActionRows(state = state, conversation = conversation)
    }
    RenameConversationSheet(state = state.renameSheet, conversation = conversation, onRename = actions.onRename)
    AddMembersSheet(
        state = state.addMembersSheet,
        conversation = conversation,
        candidates = others.filter { conversation != null && it.id !in conversation.memberIds },
        onAdd = actions.onAddMembers,
    )
    ConversationConfirmationDialogs(confirming = state.confirming, onClose = { state.confirming = null }, actions = actions)
}

@Composable
private fun ConversationActionRows(
    state: ConversationActionsState,
    conversation: Conversation,
) {
    val can = conversation.can
    Column(modifier = Modifier.fillMaxWidth()) {
        if (can.rename) {
            SheetActionRow(Res.drawable.ic_pencil, stringResource(Res.string.chat_actions_rename)) { state.openForm(state.renameSheet) }
        }
        if (can.addMembers) {
            SheetActionRow(Res.drawable.ic_user_plus, stringResource(Res.string.chat_members_add_title)) {
                state.openForm(state.addMembersSheet)
            }
        }
        if (can.leave) {
            SheetActionRow(Res.drawable.ic_log_out, stringResource(Res.string.chat_actions_leave)) {
                state.closeThen { state.confirming = ConversationConfirmation.Leave(conversation) }
            }
        }
        if (can.delete) {
            SheetActionRow(Res.drawable.ic_trash_2, stringResource(Res.string.chat_actions_delete), destructive = true) {
                state.closeThen { state.confirming = ConversationConfirmation.Delete(conversation) }
            }
        }
    }
}

/** "Leave this room?" and "Delete this room?", as the web asks them; [onClose] follows either answer. */
@Composable
internal fun ConversationConfirmationDialogs(
    confirming: ConversationConfirmation?,
    onClose: () -> Unit,
    actions: ConversationActions,
) {
    val cancel = DialogAction(stringResource(Res.string.chat_dialog_cancel), onClose)
    Dialog(
        visible = confirming is ConversationConfirmation.Leave,
        title = stringResource(Res.string.chat_leave_title),
        text = stringResource(Res.string.chat_leave_body),
        confirm =
            DialogAction(stringResource(Res.string.chat_leave_confirm)) {
                onClose()
                confirming?.let { actions.onLeave(it.conversation) }
            },
        dismiss = cancel,
    )
    Dialog(
        visible = confirming is ConversationConfirmation.Delete,
        title = stringResource(Res.string.chat_delete_title),
        text = stringResource(Res.string.chat_delete_body),
        confirm =
            DialogAction(stringResource(Res.string.chat_delete_confirm)) {
                onClose()
                confirming?.let { actions.onDelete(it.conversation) }
            },
        dismiss = cancel,
        destructive = true,
    )
}

/**
 * A sheet's action row (`.sheet .row`): the icon and the title, with an optional [supportingText] under it,
 * padded as the sheet's title is; a [destructive] one in the danger text colour.
 */
@Composable
internal fun SheetActionRow(
    icon: DrawableResource,
    title: String,
    supportingText: String? = null,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val tone = if (destructive) colors.destructiveText else null
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = icon, contentDescription = null, tint = tone ?: colors.mutedForeground)
            Column {
                Text(text = title, style = NhaTheme.typography.body, color = tone ?: colors.foreground)
                if (supportingText != null) {
                    Text(text = supportingText, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
                }
            }
        }
    }
}
