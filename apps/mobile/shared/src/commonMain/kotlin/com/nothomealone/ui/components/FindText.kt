package com.nothomealone.ui.components

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow

/** How many matches show over the field, so "Add …" stays in sight. */
internal const val FOUND_SHOWN = 5

/**
 * What the member types in the dock's field to find or add something ([input]), and whether the panel with
 * what it found is [open]. Made with [rememberFindText].
 */
@Stable
class FindText(
    val input: TextFieldState,
) {
    /** The text whose panel the member closed: it stays closed until they type on or come back to the field. */
    private var closedFor: String? by mutableStateOf(null)

    val text: String get() = input.text.toString().trim()

    val open: Boolean get() = text.isNotEmpty() && text != closedFor

    fun close() {
        closedFor = text
    }

    /** The field has the focus again: what it found shows again. */
    fun reopen() {
        closedFor = null
    }

    /** Something found was picked: the field starts over. */
    fun clear() {
        input.clearText()
        closedFor = null
    }

    /** Forgets the closed panel once the text is another, so the same text typed again opens it. */
    internal suspend fun reopenOnTyping() = snapshotFlow { text }.collect { typed -> if (typed != closedFor) closedFor = null }
}

@Composable
fun rememberFindText(): FindText {
    val input = rememberTextFieldState()
    val find = remember(input) { FindText(input) }
    LaunchedEffect(find) { find.reopenOnTyping() }
    return find
}
