package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledTextField
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/** The title at the top of a dock's panel, whole however long, with an optional second line and something at its end, such as an avatar. */
@Composable
fun PanelTitle(
    title: String,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space1, bottom = NhaSpacing.space2Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = DesignLook.panelTitle,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.semantics { heading() },
            )
            if (supporting != null) Text(text = supporting, style = DesignLook.status, color = NhaTheme.colors.mutedForeground)
        }
        trailing?.invoke()
    }
}

/** A sentence in a dock's panel, such as what a question's act will do. */
@Composable
fun PanelText(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier = modifier.fillMaxWidth().padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3Point5),
    )
}

/** The small label over a group of controls in a dock's panel, such as "Who takes part". */
@Composable
fun PanelLabel(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.label,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space3Point5, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/**
 * The first field of a form in a dock's panel: the name of what it makes, as large as the panel's title, of at
 * most [maxLength] characters. The keyboard's Done calls [onDone], as the form's wide button does. A form
 * that is only this name, or starts empty, takes the focus as it opens ([focusOnOpen]).
 */
@Composable
fun PanelNameField(
    state: TextFieldState,
    placeholder: String,
    modifier: Modifier = Modifier,
    maxLength: Int? = null,
    focusOnOpen: Boolean = false,
    onDone: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val style = DesignLook.panelTitle
    val focus = remember { FocusRequester() }
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }
    UnstyledTextField(
        state = state,
        accessibilityLabel = placeholder,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = style,
        textColor = colors.foreground,
        lineLimits = TextFieldLineLimits.SingleLine,
        inputTransformation = maxLength?.let { InputTransformation.maxLength(it) },
        keyboardOptions =
            KeyboardOptions(
                capitalization = KeyboardCapitalization.Sentences,
                imeAction = if (onDone == null) ImeAction.Unspecified else ImeAction.Done,
            ),
        onKeyboardAction = onDone?.let { done -> KeyboardActionHandler { done() } },
        modifier = modifier.focusRequester(focus).fillMaxWidth().heightIn(min = NhaSpacing.controlLg),
    ) {
        Box(
            modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.controlLg).padding(horizontal = NhaSpacing.space3),
            contentAlignment = Alignment.CenterStart,
        ) {
            TextInput(
                modifier = Modifier.fillMaxWidth(),
                placeholder = {
                    Text(
                        text = placeholder,
                        style = style,
                        fontWeight = NhaFontWeight.weightRegular,
                        color = colors.subtleForeground,
                        maxLines = 1,
                    )
                },
            )
        }
    }
}

/**
 * A longer text in a form in a dock's panel, such as a note, on a grey field that grows with it. Its [label] is
 * what screen readers call it, so a [PanelLabel] above it says the same.
 */
@Composable
fun PanelTextField(
    state: TextFieldState,
    label: String,
    placeholder: String,
    modifier: Modifier = Modifier,
    maxLength: Int? = null,
) {
    val colors = NhaTheme.colors
    val style = NhaTheme.typography.body
    UnstyledTextField(
        state = state,
        accessibilityLabel = label,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = style,
        textColor = colors.foreground,
        lineLimits = TextFieldLineLimits.MultiLine(maxHeightInLines = TEXT_FIELD_LINES),
        inputTransformation = maxLength?.let { InputTransformation.maxLength(it) },
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        modifier = modifier.fillMaxWidth().padding(horizontal = DesignLook.sidePadding),
    ) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
                    .heightIn(min = NhaSpacing.controlLg)
                    .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3),
            contentAlignment = Alignment.CenterStart,
        ) {
            TextInput(
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(text = placeholder, style = style, color = colors.mutedForeground) },
            )
        }
    }
}

/** How many lines of a [PanelTextField] show before it scrolls. */
private const val TEXT_FIELD_LINES = 5

/**
 * The question before something that can't be undone: the act in the [title], what it does in one sentence, and
 * the [act] on the red button, such as "Delete the list". Give it to the [Dock] as its panel; the cross and Back
 * call [onClose].
 */
fun questionPanel(
    key: Any,
    title: String,
    text: String,
    act: String,
    onAct: () -> Unit,
    onClose: () -> Unit,
    busy: Boolean = false,
): DockPanel =
    DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = { DockButtonRow(text = act, onClick = onAct, destructive = true, busy = busy) },
    ) {
        PanelTitle(title)
        PanelText(text)
    }
