package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.then
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledTextField
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_dock_discard
import com.nothomealone.resources.mobile_components_dock_discard_text
import com.nothomealone.resources.mobile_components_dock_discard_title
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The title at the top of a dock's panel, whole however long, with an optional second line and something at its end, such
 * as an avatar. A second line that changes while the panel is open is [announced]: read out each time, in these words.
 * It keeps room for [supportingLines], so what is under it stays where it is. [current] says before it what is chosen now.
 */
@Composable
fun PanelTitle(
    title: String,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    current: String? = null,
    announced: String? = null,
    supportingLines: Int = 1,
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
            if (current != null) Text(text = current, style = DesignLook.status, color = NhaTheme.colors.foreground)
            if (supporting != null) {
                Text(
                    text = supporting,
                    style = DesignLook.status,
                    color = NhaTheme.colors.mutedForeground,
                    minLines = supportingLines,
                    modifier =
                        if (announced == null) {
                            Modifier
                        } else {
                            Modifier.clearAndSetSemantics {
                                liveRegion = LiveRegionMode.Polite
                                contentDescription = announced
                            }
                        },
                )
            }
        }
        trailing?.invoke()
    }
}

/**
 * A sentence in a dock's panel, such as what a question's act will do, or on the page, such as what a step is for;
 * [prominent] in the main text colour, when the member must not miss it.
 */
@Composable
fun PanelText(
    text: String,
    modifier: Modifier = Modifier,
    prominent: Boolean = false,
) {
    Text(
        text = text,
        style = NhaTheme.typography.body,
        color = if (prominent) NhaTheme.colors.foreground else NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = DesignLook.sidePadding, end = DesignLook.sidePadding, bottom = NhaSpacing.space3Point5),
    )
}

/** What the panel says when nothing matches what the member typed. It is read out as it appears. */
@Composable
fun NoMatchText(
    text: String,
    modifier: Modifier = Modifier,
) = PanelText(text, modifier.semantics { liveRegion = LiveRegionMode.Polite })

/** A smaller note under a field or a choice in a dock's panel, such as what it is for; what is wrong is a [PanelError]. */
@Composable
fun PanelHint(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space3),
    )
}

/** What is wrong with the field above it in a form, in a dock's panel or on the page. It comes into view and is read out as it appears. */
@Composable
fun PanelError(
    text: String,
    modifier: Modifier = Modifier,
) {
    val view = remember { BringIntoViewRequester() }
    LaunchedEffect(view, text) { view.bringIntoView() }
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.destructiveText,
        modifier =
            modifier
                .bringIntoViewRequester(view)
                .semantics { liveRegion = LiveRegionMode.Polite }
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1),
    )
}

/**
 * The small label over a group of controls in a dock's panel, such as "Members", with an optional [value] at its end,
 * such as how many are picked, or under it where large text leaves no room.
 */
@Composable
fun PanelLabel(
    text: String,
    modifier: Modifier = Modifier,
    value: String? = null,
    strong: Boolean = false,
) {
    FlowRow(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space3Point5, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = text,
            style = NhaTheme.typography.label,
            fontWeight = if (strong) NhaFontWeight.weightSemibold else null,
            color = if (strong) NhaTheme.colors.foreground else NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(end = NhaSpacing.space2).semantics { heading() },
        )
        if (value != null) Text(text = value, style = NhaTheme.typography.label, color = NhaTheme.colors.mutedForeground)
    }
}

/** One of a [FactRow]'s facts: its [value], such as "64%", over what it is, such as "battery". */
data class Fact(
    val value: String,
    val label: String,
)

/** Two or three short facts side by side in a dock's panel, each on a grey tile; at large text one under the other. */
@Composable
fun FactRow(
    facts: List<Fact>,
    modifier: Modifier = Modifier,
) {
    val around =
        modifier
            .fillMaxWidth()
            .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space2Point5)
    if (largeText) {
        Column(modifier = around, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            facts.forEach { FactTile(it, Modifier.fillMaxWidth()) }
        }
    } else {
        Row(modifier = around.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            facts.forEach { FactTile(it, Modifier.weight(1f).fillMaxHeight()) }
        }
    }
}

@Composable
private fun FactTile(
    fact: Fact,
    modifier: Modifier,
) {
    Column(
        modifier =
            modifier
                .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
                .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3)
                .semantics(mergeDescendants = true) {},
    ) {
        Text(
            text = fact.value,
            style = DesignLook.rowTitle,
            fontWeight = NhaFontWeight.weightSemibold,
            color = NhaTheme.colors.foreground,
        )
        Text(text = fact.label, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}

/**
 * The first field of a form in a dock's panel: the name of what it makes, as large as the panel's title, of at
 * most [maxLength] characters. Large text, and a longer one that [wraps] such as a question, shows it on up to three
 * lines, but it stays one line of text. The keyboard's Done calls [onDone], as the form's wide button does. A form
 * that is only this name, or starts empty, takes the focus as it opens ([focusOnOpen]).
 */
@Composable
fun PanelNameField(
    state: TextFieldState,
    placeholder: String,
    modifier: Modifier = Modifier,
    maxLength: Int? = null,
    focusOnOpen: Boolean = false,
    wraps: Boolean = false,
    onDone: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val style = DesignLook.panelTitle
    val severalLines = wraps || largeText
    val focus = remember { FocusRequester() }
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }
    UnstyledTextField(
        state = state,
        accessibilityLabel = placeholder,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = style,
        textColor = colors.foreground,
        lineLimits = if (severalLines) TextFieldLineLimits.MultiLine(maxHeightInLines = NAME_LINES) else TextFieldLineLimits.SingleLine,
        inputTransformation =
            remember(maxLength, severalLines) {
                val limit = maxLength?.let { InputTransformation.maxLength(it) }
                if (severalLines) NoLineBreaks.then(limit ?: InputTransformation) else limit
            },
        keyboardOptions =
            KeyboardOptions(
                capitalization = KeyboardCapitalization.Sentences,
                // On several lines the keyboard would offer Enter instead.
                imeAction = if (onDone == null && !severalLines) ImeAction.Unspecified else ImeAction.Done,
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
                        maxLines = if (severalLines) NAME_LINES else 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                },
            )
        }
    }
}

/** How many lines of a name show, where it takes several, before it scrolls. */
private const val NAME_LINES = 3

/** An Enter does nothing, and pasted lines become one. */
private val NoLineBreaks =
    InputTransformation {
        val text = asCharSequence()
        if (text.none { it == '\n' || it == '\r' }) return@InputTransformation
        if (text.filterNot { it == '\n' || it == '\r' }.contentEquals(originalText)) {
            revertAllChanges()
        } else {
            for (index in text.indices) if (text[index] == '\n' || text[index] == '\r') replace(index, index + 1, " ")
        }
    }

/**
 * A longer text in a form in a dock's panel, such as a note, on a grey field that grows with it. Its [label] is
 * what screen readers call it, so a [PanelLabel] above it says the same. A year or a like number is [digitsOnly], on
 * one line, and so is a [webAddress]. A field the member just asked for takes the focus as it opens ([focusOnOpen]).
 */
@Composable
fun PanelTextField(
    state: TextFieldState,
    label: String,
    placeholder: String,
    modifier: Modifier = Modifier,
    maxLength: Int? = null,
    digitsOnly: Boolean = false,
    webAddress: Boolean = false,
    focusOnOpen: Boolean = false,
) {
    val colors = NhaTheme.colors
    val style = NhaTheme.typography.body
    val focus = remember { FocusRequester() }
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }
    UnstyledTextField(
        state = state,
        accessibilityLabel = label,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = style,
        textColor = colors.foreground,
        lineLimits =
            if (digitsOnly ||
                webAddress
            ) {
                TextFieldLineLimits.SingleLine
            } else {
                TextFieldLineLimits.MultiLine(maxHeightInLines = TEXT_FIELD_LINES)
            },
        inputTransformation =
            remember(maxLength, digitsOnly) {
                val limit = maxLength?.let { InputTransformation.maxLength(it) }
                if (digitsOnly) OnlyDigits.then(limit ?: InputTransformation) else limit
            },
        keyboardOptions =
            when {
                digitsOnly -> KeyboardOptions(keyboardType = KeyboardType.Number)
                webAddress -> KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false)
                else -> KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)
            },
        modifier = modifier.focusRequester(focus).fillMaxWidth().padding(horizontal = DesignLook.sidePadding),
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

private val OnlyDigits = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }

/**
 * The question before something that can't be undone: the act in the [title], what it does in one sentence, and
 * the [act] on the red button, such as "Delete the list". Give it to the [Dock] as its panel; the cross and Back
 * call [onClose]. An act that deletes nothing is not [destructive]: its button is orange.
 */
fun questionPanel(
    key: Any,
    title: String,
    text: String,
    act: String,
    onAct: () -> Unit,
    onClose: () -> Unit,
    busy: Boolean = false,
    destructive: Boolean = true,
): DockPanel =
    DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = { DockButtonRow(text = act, onClick = onAct, destructive = destructive, busy = busy) },
    ) {
        PanelTitle(title)
        PanelText(text)
    }

/** Asks whether the changes of a [restingForm] may go; a form in a [DockPanel] asks by itself. */
@Composable
fun discardPanel(
    onDiscard: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = "discard",
        title = stringResource(Res.string.mobile_components_dock_discard_title),
        text = stringResource(Res.string.mobile_components_dock_discard_text),
        act = stringResource(Res.string.mobile_components_dock_discard),
        onAct = onDiscard,
        onClose = onClose,
    )
