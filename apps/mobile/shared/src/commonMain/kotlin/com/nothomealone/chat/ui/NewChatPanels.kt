package com.nothomealone.chat.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.chat.data.ROOM_NAME_MAX_LENGTH
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_members_none_to_add
import com.nothomealone.resources.chat_new_members
import com.nothomealone.resources.chat_new_none_to_message
import com.nothomealone.resources.chat_new_room_title
import com.nothomealone.resources.chat_screens_everyone
import com.nothomealone.resources.chat_screens_make_room
import com.nothomealone.resources.chat_screens_make_the_room
import com.nothomealone.resources.chat_screens_new_chat
import com.nothomealone.resources.chat_screens_new_chat_text
import com.nothomealone.resources.chat_screens_only_its_members
import com.nothomealone.resources.chat_screens_picked
import com.nothomealone.resources.chat_screens_room_name
import com.nothomealone.resources.chat_screens_who_sees_it
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import org.jetbrains.compose.resources.stringResource

/** What starting a chat does: the screen wires it to [ConversationsViewModel]. */
internal class NewConversationActions(
    val onCreateRoom: (name: String) -> Unit = {},
    val onCreatePrivateRoom: (name: String, memberIds: List<String>) -> Unit = { _, _ -> },
    val onOpenDirectMessage: (memberId: String) -> Unit = {},
)

/** A new room as filled in: its [name], and whether the whole family sees it or only the members [picked]. */
@Stable
internal class RoomForm(
    val name: TextFieldState,
) {
    var forEveryone by mutableStateOf(false)
    var picked by mutableStateOf(emptyList<String>())

    val changed: Boolean get() = name.text.isNotBlank() || forEveryone || picked.isNotEmpty()

    /** A private room needs a member besides the one making it. */
    val complete: Boolean get() = name.text.isNotBlank() && (forEveryone || picked.isNotEmpty())

    fun create(actions: NewConversationActions) {
        val trimmed = name.text.trim().toString()
        if (forEveryone) actions.onCreateRoom(trimmed) else actions.onCreatePrivateRoom(trimmed, picked)
    }
}

@Composable
internal fun rememberRoomForm(name: String = ""): RoomForm {
    val field = rememberTextFieldState(name)
    return remember(field) { RoomForm(field) }
}

/** Behind the dock's plus: the [others] to write to, and the wide button to a room for several. */
@Composable
internal fun newChatPanel(
    others: List<Member>,
    onPick: (Member) -> Unit,
    onMakeRoom: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_screens_new_chat)
    return DockPanel(
        key = "chats-new",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(text = stringResource(Res.string.chat_screens_make_room), icon = Res.drawable.ic_users, onClick = onMakeRoom)
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.chat_screens_new_chat_text))
        NewChatPeople(others, onPick)
    }
}

/** A row per member to write to. */
@Composable
internal fun NewChatPeople(
    others: List<Member>,
    onPick: (Member) -> Unit,
) {
    if (others.isEmpty()) PanelText(stringResource(Res.string.chat_new_none_to_message))
    others.forEach { member ->
        ScreenRow(title = member.displayName, lead = { MemberLead(member) }, onClick = { onPick(member) })
    }
}

/** A new room's form, starting with the [name] typed in the dock, if any. */
@Composable
internal fun newRoomPanel(
    name: String,
    others: List<Member>,
    actions: NewConversationActions,
    onClose: () -> Unit,
): DockPanel {
    val form = rememberRoomForm(name)

    fun create() {
        if (!form.complete) return
        onClose()
        form.create(actions)
    }
    return DockPanel(
        key = "chats-new-room",
        title = stringResource(Res.string.chat_new_room_title),
        onClose = onClose,
        hasUnsavedChanges = form.changed,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_screens_make_the_room),
                onClick = ::create,
                enabled = form.complete,
            )
        },
    ) {
        NewRoomFields(form, others, onDone = ::create)
    }
}

/** The new room's name, who sees it and, unless everyone does, its members from [others]. */
@Composable
internal fun NewRoomFields(
    form: RoomForm,
    others: List<Member>,
    onDone: () -> Unit,
) {
    PanelNameField(
        state = form.name,
        placeholder = stringResource(Res.string.chat_screens_room_name),
        maxLength = ROOM_NAME_MAX_LENGTH,
        focusOnOpen = form.name.text.isEmpty(),
        onDone = onDone,
    )
    PanelLabel(stringResource(Res.string.chat_screens_who_sees_it))
    ChipGroup {
        ChoiceChip(
            text = stringResource(Res.string.chat_screens_only_its_members),
            selected = !form.forEveryone,
            onSelectedChange = { form.forEveryone = false },
            onlyOne = true,
            icon = Res.drawable.ic_lock,
        )
        ChoiceChip(
            text = stringResource(Res.string.chat_screens_everyone),
            selected = form.forEveryone,
            onSelectedChange = { form.forEveryone = true },
            onlyOne = true,
            icon = Res.drawable.ic_users,
        )
    }
    if (form.forEveryone) return
    PanelLabel(
        text = stringResource(Res.string.chat_new_members),
        value = stringResource(Res.string.chat_screens_picked, form.picked.size.toString()),
    )
    if (others.isEmpty()) PanelText(stringResource(Res.string.chat_members_none_to_add))
    MemberPickRows(others, form.picked, onChange = { form.picked = it })
}
