package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_kind_direct
import com.nothomealone.resources.chat_list_new_conversation
import com.nothomealone.resources.chat_new_create
import com.nothomealone.resources.chat_new_direct_hint
import com.nothomealone.resources.chat_new_members
import com.nothomealone.resources.chat_new_needs_members
import com.nothomealone.resources.chat_new_none_to_message
import com.nothomealone.resources.chat_new_private
import com.nothomealone.resources.chat_new_private_hint
import com.nothomealone.resources.chat_new_private_title
import com.nothomealone.resources.chat_new_room
import com.nothomealone.resources.chat_new_room_hint
import com.nothomealone.resources.chat_new_room_title
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What the new conversation's forms do: the screen wires them to [ConversationsViewModel]. */
internal class NewConversationActions(
    val onCreateRoom: (name: String) -> Unit = {},
    val onCreatePrivateRoom: (name: String, memberIds: List<String>) -> Unit = { _, _ -> },
    val onOpenDirectMessage: (memberId: String) -> Unit = {},
)

/** The New conversation sheet and the form sheet each of its choices opens. Made with [rememberNewConversationState]. */
@Stable
internal class NewConversationState(
    private val scope: CoroutineScope,
    val choiceSheet: BottomSheetState,
    val roomSheet: BottomSheetState,
    val privateRoomSheet: BottomSheetState,
    val directSheet: BottomSheetState,
) {
    private var moves by mutableIntStateOf(0)

    /** Whether any of its sheets is open, or is giving way to another, when for a moment none is. */
    val isOpen: Boolean
        get() = moves > 0 || listOf(choiceSheet, roomSheet, privateRoomSheet, directSheet).any(BottomSheetState::isVisible)

    /** New conversation. */
    fun open() = move { choiceSheet.show() }

    /** One of the choices: the choice sheet gives way to [form]'s. */
    fun choose(form: BottomSheetState) =
        move {
            choiceSheet.hide()
            form.show()
        }

    private fun move(steps: suspend () -> Unit) {
        moves++
        scope.launch {
            try {
                steps()
            } finally {
                moves--
            }
        }
    }
}

@Composable
internal fun rememberNewConversationState(): NewConversationState {
    val scope = rememberCoroutineScope()
    val choiceSheet = rememberBottomSheetState()
    val roomSheet = rememberBottomSheetState()
    // A long form, with a checkbox per member: it opens at full height, its Create always in reach.
    val privateRoomSheet = rememberBottomSheetState(fullHeight = true)
    val directSheet = rememberBottomSheetState()
    return remember(scope, choiceSheet, roomSheet, privateRoomSheet, directSheet) {
        NewConversationState(scope, choiceSheet, roomSheet, privateRoomSheet, directSheet)
    }
}

/**
 * New conversation (design 7.1): the web's three choices, Room, Private room and Direct message, each
 * opening its own form sheet. [others] are those the member may add or write to.
 */
@Composable
internal fun NewConversationLayer(
    state: NewConversationState,
    others: List<Member>,
    actions: NewConversationActions,
) {
    BottomSheet(state = state.choiceSheet, onDismiss = {}, title = stringResource(Res.string.chat_list_new_conversation)) {
        Column(modifier = Modifier.fillMaxWidth()) {
            ChoiceRow(Res.drawable.ic_users, Res.string.chat_new_room, Res.string.chat_new_room_hint) {
                state.choose(state.roomSheet)
            }
            ChoiceRow(Res.drawable.ic_lock, Res.string.chat_new_private, Res.string.chat_new_private_hint) {
                state.choose(state.privateRoomSheet)
            }
            ChoiceRow(Res.drawable.ic_user, Res.string.chat_kind_direct, Res.string.chat_new_direct_hint) {
                state.choose(state.directSheet)
            }
        }
    }
    NewRoomSheet(state = state.roomSheet, onCreate = actions.onCreateRoom)
    NewPrivateRoomSheet(state = state.privateRoomSheet, others = others, onCreate = actions.onCreatePrivateRoom)
    DirectMessageSheet(state = state.directSheet, others = others, onPick = actions.onOpenDirectMessage)
}

/** New room: its Name, and "Create", which closes the sheet; the room opens once made. Each opening starts empty. */
@Composable
private fun NewRoomSheet(
    state: BottomSheetState,
    onCreate: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberTextFieldState()
    var needsName by remember { mutableStateOf(false) }

    fun submit() {
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        if (needsName) return
        onCreate(trimmed)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            name.clearText()
            needsName = false
        },
        title = stringResource(Res.string.chat_new_room_title),
        footer = { SheetSubmit(stringResource(Res.string.chat_new_create), onClick = ::submit) },
    ) {
        SheetForm {
            SheetHint(stringResource(Res.string.chat_new_room_hint))
            RoomNameField(state = name, needsName = needsName, onDone = ::submit, onTyped = { if (it) needsName = false })
        }
    }
}

/**
 * New private room: its Name and its members besides the member making it, at least one, and "Create",
 * which closes the sheet; the room opens once made. Each opening starts empty.
 */
@Composable
private fun NewPrivateRoomSheet(
    state: BottomSheetState,
    others: List<Member>,
    onCreate: (String, List<String>) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberTextFieldState()
    var picked by remember { mutableStateOf(emptyList<String>()) }
    var needsName by remember { mutableStateOf(false) }
    var needsMembers by remember { mutableStateOf(false) }

    fun submit() {
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        needsMembers = picked.isEmpty()
        if (needsName || needsMembers) return
        onCreate(trimmed, picked)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            name.clearText()
            picked = emptyList()
            needsName = false
            needsMembers = false
        },
        title = stringResource(Res.string.chat_new_private_title),
        footer = { SheetSubmit(stringResource(Res.string.chat_new_create), onClick = ::submit) },
    ) {
        SheetForm {
            SheetHint(stringResource(Res.string.chat_new_private_hint))
            RoomNameField(state = name, needsName = needsName, onDone = ::submit, onTyped = { if (it) needsName = false })
            MemberPicker(
                label = stringResource(Res.string.chat_new_members),
                members = others,
                picked = picked,
                onChange = {
                    picked = it
                    needsMembers = false
                },
                error = if (needsMembers) stringResource(Res.string.chat_new_needs_members) else null,
            )
        }
    }
}

/** Direct message: a row per member; picking one closes the sheet and opens their direct message, made if new. */
@Composable
private fun DirectMessageSheet(
    state: BottomSheetState,
    others: List<Member>,
    onPick: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.chat_kind_direct)) {
        MemberChoiceList(members = others, noneText = stringResource(Res.string.chat_new_none_to_message)) { member ->
            onPick(member.id)
            scope.launch { state.hide() }
        }
    }
}

/** One of New conversation's choices: its icon, its name and what it is. */
@Composable
private fun ChoiceRow(
    icon: DrawableResource,
    title: StringResource,
    hint: StringResource,
    onClick: () -> Unit,
) = SheetActionRow(icon = icon, title = stringResource(title), supportingText = stringResource(hint), onClick = onClick)

@Composable
private fun SheetHint(text: String) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
}
