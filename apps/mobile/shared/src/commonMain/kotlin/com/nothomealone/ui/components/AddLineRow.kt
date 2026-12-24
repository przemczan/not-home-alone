package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledTextField
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_plus
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * The last row of a short list in a form in the dock's panel, which adds to it, such as a task's steps: a line to type
 * on. The keyboard's Next, or the arrow [addLabel] names, answers the trimmed text through [onAdd] and empties the line,
 * which keeps the focus for the next one. A text [onAdd] doesn't take, such as one already in the list, stays on it.
 * A line the member just asked for takes the focus as it opens ([focusOnOpen]).
 */
@Composable
fun AddLineRow(
    state: TextFieldState,
    placeholder: String,
    addLabel: String,
    onAdd: (String) -> Boolean,
    modifier: Modifier = Modifier,
    maxLength: Int? = null,
    focusOnOpen: Boolean = false,
) {
    val colors = NhaTheme.colors
    val focus = remember { FocusRequester() }
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }

    fun add() {
        val text = state.text.toString().trim()
        if (text.isEmpty()) return
        if (onAdd(text)) state.clearText()
    }
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space14).padding(horizontal = DesignLook.sidePadding),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        LeadSlot { Icon(icon = Res.drawable.ic_plus, contentDescription = null, tint = colors.foreground) }
        UnstyledTextField(
            state = state,
            accessibilityLabel = placeholder,
            cursorBrush = SolidColor(colors.indicator),
            selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
            textStyle = DesignLook.rowTitle,
            textColor = colors.foreground,
            lineLimits = TextFieldLineLimits.SingleLine,
            inputTransformation = maxLength?.let { InputTransformation.maxLength(it) },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
            onKeyboardAction = KeyboardActionHandler { add() },
            modifier = modifier.weight(1f).focusRequester(focus).heightIn(min = NhaSpacing.controlLg),
        ) {
            Box(modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.controlLg), contentAlignment = Alignment.CenterStart) {
                TextInput(
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = {
                        Text(
                            text = placeholder,
                            style = DesignLook.rowTitle,
                            color = colors.mutedForeground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    },
                )
            }
        }
        if (state.text.isNotBlank()) StepButton(icon = Res.drawable.ic_arrow_up, label = addLabel, onClick = ::add)
    }
}
