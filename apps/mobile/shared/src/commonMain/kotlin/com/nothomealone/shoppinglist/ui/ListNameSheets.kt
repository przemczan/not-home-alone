package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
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
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_list_dialog_name
import com.nothomealone.resources.shopping_list_list_dialog_needs_name
import com.nothomealone.resources.shopping_list_new_list_create
import com.nothomealone.resources.shopping_list_new_list_private
import com.nothomealone.resources.shopping_list_new_list_private_hint
import com.nothomealone.resources.shopping_list_new_list_title
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.resources.shopping_list_rename_list_save
import com.nothomealone.resources.shopping_list_rename_list_title
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** The contracts' `LIST_NAME_MAX_LENGTH`. */
private const val LIST_NAME_MAX_LENGTH = 80

/**
 * New list (design 6.1): the List name, the Private list switch and its hint, and "Make the list", which
 * closes the sheet and makes the list, the screen opening it once made. Each opening starts empty.
 */
@Composable
internal fun NewListSheet(
    state: BottomSheetState,
    needsConnection: Boolean,
    onCreate: (name: String, isPrivate: Boolean) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberTextFieldState()
    var isPrivate by remember { mutableStateOf(false) }
    var needsName by remember { mutableStateOf(false) }

    fun submit() {
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        if (needsName || needsConnection) return
        onCreate(trimmed, isPrivate)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            name.clearText()
            isPrivate = false
            needsName = false
        },
        title = stringResource(Res.string.shopping_list_new_list_title),
        footer = { SheetSubmit(stringResource(Res.string.shopping_list_new_list_create), needsConnection, onClick = ::submit) },
    ) {
        SheetForm {
            ListNameField(state = name, needsName = needsName, onDone = ::submit, onTyped = { if (it) needsName = false })
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                Switch(
                    checked = isPrivate,
                    onCheckedChange = { isPrivate = it },
                    label = stringResource(Res.string.shopping_list_new_list_private),
                )
                Text(
                    text = stringResource(Res.string.shopping_list_new_list_private_hint),
                    style = NhaTheme.typography.caption,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
        }
    }
}

/** Rename the list: its name as it is now, and "Save the name", which closes the sheet; the same name sends nothing. */
@Composable
internal fun RenameListSheet(
    state: BottomSheetState,
    list: ShoppingList?,
    needsConnection: Boolean,
    onRename: (ShoppingList, String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberTextFieldState()
    var needsName by remember { mutableStateOf(false) }
    LaunchedEffect(list) { list?.let { name.setTextAndPlaceCursorAtEnd(it.name) } }

    fun submit() {
        val renamed = list ?: return
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        if (needsName || needsConnection) return
        onRename(renamed, trimmed)
        scope.launch { state.hide() }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            list?.let { name.setTextAndPlaceCursorAtEnd(it.name) }
            needsName = false
        },
        title = stringResource(Res.string.shopping_list_rename_list_title),
        footer = { SheetSubmit(stringResource(Res.string.shopping_list_rename_list_save), needsConnection, onClick = ::submit) },
    ) {
        SheetForm { ListNameField(state = name, needsName = needsName, onDone = ::submit, onTyped = { if (it) needsName = false }) }
    }
}

@Composable
private fun SheetForm(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        content()
    }
}

/** A sheet's footer button, off with "Needs a connection" above it while [needsConnection]. */
@Composable
private fun SheetSubmit(
    text: String,
    needsConnection: Boolean,
    onClick: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        if (needsConnection) {
            Text(
                text = stringResource(Res.string.shopping_list_offline_needs_connection),
                style = NhaTheme.typography.caption,
                color = NhaTheme.colors.mutedForeground,
            )
        }
        Button(text = text, onClick = onClick, enabled = !needsConnection, modifier = Modifier.fillMaxWidth())
    }
}

/**
 * The List name, at most [LIST_NAME_MAX_LENGTH] characters, saying "Give the list a name." once submitted
 * without one; [onTyped] says whether it has a name as it is typed, which clears that.
 */
@Composable
private fun ListNameField(
    state: TextFieldState,
    needsName: Boolean,
    onDone: () -> Unit,
    onTyped: (hasName: Boolean) -> Unit,
) {
    LaunchedEffect(state) {
        snapshotFlow { state.text.isNotBlank() }.collect(onTyped)
    }
    Field(
        label = stringResource(Res.string.shopping_list_list_dialog_name),
        error = if (needsName) stringResource(Res.string.shopping_list_list_dialog_needs_name) else null,
    ) { control ->
        Input(
            state = state,
            field = control,
            inputTransformation = InputTransformation.maxLength(LIST_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            onKeyboardAction = { onDone() },
        )
    }
}
