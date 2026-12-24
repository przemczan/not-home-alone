package com.nothomealone.chat.ui

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ROOM_NAME_MAX_LENGTH
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_actions_members
import com.nothomealone.resources.chat_actions_rename
import com.nothomealone.resources.chat_members_add_title
import com.nothomealone.resources.chat_members_none_to_add
import com.nothomealone.resources.chat_screens_add_members_text
import com.nothomealone.resources.chat_screens_add_to_chat
import com.nothomealone.resources.chat_screens_delete_act
import com.nothomealone.resources.chat_screens_delete_text
import com.nothomealone.resources.chat_screens_delete_title
import com.nothomealone.resources.chat_screens_leave_act
import com.nothomealone.resources.chat_screens_leave_text
import com.nothomealone.resources.chat_screens_leave_title
import com.nothomealone.resources.chat_screens_needs_connection
import com.nothomealone.resources.chat_screens_option_files
import com.nothomealone.resources.chat_screens_option_pinned
import com.nothomealone.resources.chat_screens_option_search
import com.nothomealone.resources.chat_screens_room_name
import com.nothomealone.resources.chat_screens_save_name
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_user_plus
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.stringResource

/** Which of one chat's panels is open. */
internal enum class ConversationPanel { Options, AddMembers, Rename, Leave, Delete }

/**
 * The open one of [conversation]'s panels, on the chats list, in the chat and on its members: its options, adding
 * members, a new name, and the questions before leaving and deleting it. The options hold only what the
 * server lets the member do, and with [needsConnection] only what changes nothing, saying so. [others] are the
 * members of the family who may be added; those already in it aren't offered. Adding opens with [pickedToAdd] picked.
 */
@Composable
internal fun conversationPanel(
    panel: ConversationPanel,
    conversation: Conversation,
    name: String,
    others: List<Member>,
    needsConnection: Boolean,
    actions: ConversationActions,
    links: ConversationLinks,
    onPanel: (ConversationPanel?) -> Unit,
    pickedToAdd: List<String> = emptyList(),
): DockPanel {
    val close = { onPanel(null) }
    return when (panel) {
        ConversationPanel.Options -> {
            conversationOptionsPanel(conversation, name, needsConnection, links, onPanel)
        }

        ConversationPanel.AddMembers -> {
            addMembersPanel(
                candidates = others.filter { it.id !in conversation.memberIds },
                pickedFirst = pickedToAdd,
                onAdd = { actions.onAddMembers(conversation, it) },
                onClose = close,
            )
        }

        ConversationPanel.Rename -> {
            renameConversationPanel(name, onRename = { actions.onRename(conversation, it) }, onClose = close)
        }

        ConversationPanel.Leave -> {
            questionPanel(
                key = "conversation-leave",
                title = stringResource(Res.string.chat_screens_leave_title, name),
                text = stringResource(Res.string.chat_screens_leave_text),
                act = stringResource(Res.string.chat_screens_leave_act),
                onAct = {
                    close()
                    actions.onLeave(conversation)
                },
                onClose = close,
            )
        }

        ConversationPanel.Delete -> {
            questionPanel(
                key = "conversation-delete",
                title = stringResource(Res.string.chat_screens_delete_title, name),
                text = stringResource(Res.string.chat_screens_delete_text),
                act = stringResource(Res.string.chat_screens_delete_act),
                onAct = {
                    close()
                    actions.onDelete(conversation)
                },
                onClose = close,
            )
        }
    }
}

@Composable
private fun conversationOptionsPanel(
    conversation: Conversation,
    name: String,
    needsConnection: Boolean,
    links: ConversationLinks,
    onPanel: (ConversationPanel?) -> Unit,
): DockPanel {
    val supporting = conversationSubtitle(conversation)
    val can = conversation.can
    return DockPanel(key = "conversation-options", title = name, onClose = { onPanel(null) }) {
        PanelTitle(name, supporting = supporting)
        val tiles =
            buildList {
                links.onSearch?.let { onSearch ->
                    add(
                        OptionTile(
                            stringResource(Res.string.chat_screens_option_search),
                            Res.drawable.ic_search,
                            onClick = closeThen { onSearch(conversation) },
                        ),
                    )
                }
                links.onOpenPins?.let { onOpenPins ->
                    add(
                        OptionTile(
                            stringResource(Res.string.chat_screens_option_pinned),
                            Res.drawable.ic_pin,
                            onClick = closeThen { onOpenPins(conversation) },
                        ),
                    )
                }
                links.onOpenFiles?.let { onOpenFiles ->
                    add(
                        OptionTile(
                            stringResource(Res.string.chat_screens_option_files),
                            Res.drawable.ic_image,
                            onClick = closeThen { onOpenFiles(conversation) },
                        ),
                    )
                }
                val onOpenMembers = links.onOpenMembers
                if (onOpenMembers != null && conversation.kind != ConversationKind.Direct) {
                    add(
                        OptionTile(
                            stringResource(Res.string.chat_actions_members),
                            Res.drawable.ic_users,
                            onClick = closeThen { onOpenMembers(conversation) },
                        ),
                    )
                }
            }
        if (tiles.isNotEmpty()) OptionTiles(tiles)
        if (needsConnection) {
            PanelText(stringResource(Res.string.chat_screens_needs_connection))
            return@DockPanel
        }
        if (can.addMembers) {
            OptionRow(
                text = stringResource(Res.string.chat_members_add_title),
                icon = Res.drawable.ic_user_plus,
                onClick = closeThen { onPanel(ConversationPanel.AddMembers) },
            )
        }
        if (can.rename) {
            OptionRow(
                text = stringResource(Res.string.chat_actions_rename),
                icon = Res.drawable.ic_pencil,
                onClick = closeThen { onPanel(ConversationPanel.Rename) },
            )
        }
        if (can.leave) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_leave_act),
                icon = Res.drawable.ic_log_out,
                onClick = closeThen { onPanel(ConversationPanel.Leave) },
            )
        }
        if (can.delete) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_delete_act),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { onPanel(ConversationPanel.Delete) },
                destructive = true,
            )
        }
    }
}

@Composable
private fun addMembersPanel(
    candidates: List<Member>,
    pickedFirst: List<String>,
    onAdd: (List<String>) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var picked by remember { mutableStateOf(pickedFirst) }
    val title = stringResource(Res.string.chat_members_add_title)
    return DockPanel(
        key = "conversation-add-members",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = picked != pickedFirst,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_screens_add_to_chat),
                icon = Res.drawable.ic_user_plus,
                onClick = {
                    onClose()
                    onAdd(picked)
                },
                enabled = picked.isNotEmpty(),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.chat_screens_add_members_text))
        if (candidates.isEmpty()) PanelText(stringResource(Res.string.chat_members_none_to_add))
        MemberPickRows(candidates, picked, onChange = { picked = it })
    }
}

/** The members to pick from in a panel, each with their avatar and a check once [picked], kept in the order picked. */
@Composable
internal fun MemberPickRows(
    members: List<Member>,
    picked: List<String>,
    onChange: (List<String>) -> Unit,
) {
    members.forEach { member ->
        val isPicked = member.id in picked
        PickRow(
            text = member.displayName,
            picked = isPicked,
            onPick = { onChange(if (isPicked) picked - member.id else picked + member.id) },
            lead = { MemberLead(member) },
        )
    }
}

@Composable
private fun renameConversationPanel(
    current: String,
    onRename: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val name = rememberTextFieldState(current)
    val label = stringResource(Res.string.chat_screens_room_name)

    fun save() {
        if (name.text.isBlank()) return
        onClose()
        onRename(name.text.toString())
    }
    return DockPanel(
        key = "conversation-rename",
        title = label,
        onClose = onClose,
        hasUnsavedChanges = name.text.trim().toString() != current,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_screens_save_name),
                onClick = ::save,
                enabled = name.text.isNotBlank(),
            )
        },
    ) {
        PanelLabel(label)
        PanelNameField(state = name, placeholder = label, maxLength = ROOM_NAME_MAX_LENGTH, focusOnOpen = true, onDone = ::save)
    }
}
