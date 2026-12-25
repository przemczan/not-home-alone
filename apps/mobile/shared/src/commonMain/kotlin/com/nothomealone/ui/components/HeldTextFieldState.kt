package com.nothomealone.ui.components

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.drop

/**
 * A field's text as the ViewModel holds it in [value]: each edit goes to [onEdit], and a change the
 * ViewModel makes itself, such as clearing a wrong code, shows in the field without coming back as an edit.
 * An edit can come back in [value] after the member typed on, so it never replaces what the field shows by then.
 * The ViewModel keeps the text, so the field isn't saved with the activity's state, where a password typed
 * in it, such as an admin's one-time password, would be written too.
 */
@Composable
internal fun rememberHeldTextFieldState(
    value: String,
    onEdit: (String) -> Unit,
): TextFieldState {
    val state = remember { TextFieldState(value) }
    val held by rememberUpdatedState(value)
    val currentOnEdit by rememberUpdatedState(onEdit)
    // Edits given to the ViewModel that haven't come back in [value] yet, oldest first.
    val sent = remember { ArrayDeque<String>() }
    LaunchedEffect(value) {
        when (value) {
            sent.lastOrNull() -> {
                sent.clear()
            }

            in sent -> {
                sent.subList(0, sent.indexOf(value) + 1).clear()
            }

            else -> {
                sent.clear()
                if (state.text.toString() != value) state.setTextAndPlaceCursorAtEnd(value)
            }
        }
    }
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.drop(1).collect { text ->
            if (text != (sent.lastOrNull() ?: held)) {
                sent.addLast(text)
                currentOnEdit(text)
            }
        }
    }
    return state
}
