package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.chat.data.Conversation
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_members_add
import com.nothomealone.resources.chat_members_add_title
import com.nothomealone.resources.chat_new_members
import com.nothomealone.resources.chat_new_name
import com.nothomealone.resources.chat_new_needs_members
import com.nothomealone.resources.chat_new_needs_name
import com.nothomealone.resources.chat_rename_save
import com.nothomealone.resources.chat_rename_title
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** The contracts' `ROOM_NAME_MAX_LENGTH`. */
private const val ROOM_NAME_MAX_LENGTH = 80

/** Rename the room: its name as it is now, and "Save", which closes the sheet; the same name sends nothing. */
@Composable
internal fun RenameConversationSheet(
    state: BottomSheetState,
    conversation: Conversation?,
    onRename: (Conversation, String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberTextFieldState()
    var needsName by remember { mutableStateOf(false) }
    LaunchedEffect(conversation) { conversation?.let { name.setTextAndPlaceCursorAtEnd(it.name.orEmpty()) } }

    fun submit() {
        val renamed = conversation ?: return
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        if (needsName) return
        onRename(renamed, trimmed)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            conversation?.let { name.setTextAndPlaceCursorAtEnd(it.name.orEmpty()) }
            needsName = false
        },
        title = stringResource(Res.string.chat_rename_title),
        footer = { SheetSubmit(stringResource(Res.string.chat_rename_save), onClick = ::submit) },
    ) {
        SheetForm { RoomNameField(state = name, needsName = needsName, onDone = ::submit, onTyped = { if (it) needsName = false }) }
    }
}

/**
 * Add members to a private room: a checkbox for each of [candidates], those not in it yet, and "Add",
 * which needs one picked. Each opening starts with none picked.
 */
@Composable
internal fun AddMembersSheet(
    state: BottomSheetState,
    conversation: Conversation?,
    candidates: List<ChatMember>,
    onAdd: (Conversation, List<String>) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var picked by remember { mutableStateOf(emptyList<String>()) }
    var needsMembers by remember { mutableStateOf(false) }

    fun submit() {
        val room = conversation ?: return
        needsMembers = picked.isEmpty()
        if (needsMembers) return
        onAdd(room, picked)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            picked = emptyList()
            needsMembers = false
        },
        title = stringResource(Res.string.chat_members_add_title),
        footer = { SheetSubmit(stringResource(Res.string.chat_members_add), onClick = ::submit) },
    ) {
        SheetForm {
            MemberPicker(
                label = stringResource(Res.string.chat_new_members),
                members = candidates,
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

/** A form sheet's body, padded as the sheet's title is. */
@Composable
internal fun SheetForm(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        content()
    }
}

/** A form sheet's footer button, the sheet's width. */
@Composable
internal fun SheetSubmit(
    text: String,
    onClick: () -> Unit,
) {
    Button(text = text, onClick = onClick, modifier = Modifier.fillMaxWidth())
}

/**
 * The room's Name, at most [ROOM_NAME_MAX_LENGTH] characters, saying "Give the room a name." once
 * submitted without one; [onTyped] says whether it has a name as it is typed, which clears that.
 */
@Composable
internal fun RoomNameField(
    state: TextFieldState,
    needsName: Boolean,
    onDone: () -> Unit,
    onTyped: (hasName: Boolean) -> Unit,
) {
    LaunchedEffect(state) {
        snapshotFlow { state.text.isNotBlank() }.collect(onTyped)
    }
    Field(
        label = stringResource(Res.string.chat_new_name),
        error = if (needsName) stringResource(Res.string.chat_new_needs_name) else null,
    ) { control ->
        Input(
            state = state,
            field = control,
            inputTransformation = InputTransformation.maxLength(ROOM_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            onKeyboardAction = { onDone() },
        )
    }
}
