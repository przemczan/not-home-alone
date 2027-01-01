package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.composeunstyled.TextInput
import com.composeunstyled.UnstyledButton
import com.composeunstyled.UnstyledTextField
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_ellipsis
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_components_bottom_sheet_close
import com.nothomealone.resources.mobile_components_dock_clear
import com.nothomealone.resources.mobile_components_menu_more
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** How many lines a field that takes several grows to before it scrolls. */
private const val MAX_FIELD_LINES = 5

/** An icon button in the dock's right place, named by its [label] for screen readers. */
class DockAction(
    val label: String,
    val icon: DrawableResource = Res.drawable.ic_plus,
    /** How many there are behind it, such as comments; none for 0. They aren't new, so the number isn't orange. */
    val count: Int = 0,
    /** It is on its way: a spinner stands in for the icon, and it can't be tapped again. */
    val busy: Boolean = false,
    val onClick: () -> Unit,
)

/** A second choice that needs words, such as "Not now": a grey wide button above the dock's orange one. */
class DockChoice(
    val label: String,
    val onClick: () -> Unit,
)

/**
 * The dock's row for a list you can add to and for a chat: options at the left, the field, and an orange
 * plus that opens the [fullForm]. While the field holds text or the focus, the left place is a cross that
 * clears it and stops typing, and with text in it the right place is an arrow that calls [onSend] with the
 * trimmed text and empties the field. The keyboard's own Send does the same on a [singleLine] field. A list you
 * can only look at gives no [onSend]: its field only finds, so the right place has the [secondary] action in grey,
 * or stays empty, and the keyboard offers Search, which closes it. A screen or panel that is there to type in, such as a search or a place, takes
 * the focus as it opens ([focusOnOpen]). [onFocus] says the field has the focus, as a [FindText] wants to know.
 *
 * Under an open panel only the cross stays, as the field and the right place would act on the screen behind it. A panel
 * that [DockPanel.keepsTyping], such as what the field found, keeps them.
 *
 * While not [enabled], as in a read-only module offline, the field and the plus are greyed and the
 * [placeholder] says why; the options stay, since reading still works. While not [sendEnabled] only the arrow is greyed,
 * as when what is typed can't be sent as it is, and the text stays.
 */
@Composable
fun DockFieldRow(
    state: TextFieldState,
    placeholder: String,
    sendLabel: String? = null,
    onSend: ((String) -> Unit)? = null,
    modifier: Modifier = Modifier,
    onOptions: (() -> Unit)? = null,
    fullForm: DockAction? = null,
    secondary: DockAction? = null,
    sendIcon: DrawableResource = Res.drawable.ic_arrow_up,
    enabled: Boolean = true,
    sendEnabled: Boolean = true,
    singleLine: Boolean = true,
    maxLength: Int? = null,
    focusOnOpen: Boolean = false,
    onFocus: () -> Unit = {},
) {
    // Kept while a panel hides the field, which doesn't take the focus again once it is back.
    val focusTaken = rememberSaveable { mutableStateOf(false) }
    if (LocalDockFieldHidden.current) {
        DockRowLayout(modifier) { DockLeftPlace(onOptions) }
        return
    }
    val focusManager = LocalFocusManager.current
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    val currentOnFocus by rememberUpdatedState(onFocus)
    LaunchedEffect(focused) { if (focused) currentOnFocus() }
    val closePanel = LocalDockClose.current
    val hasText = state.text.isNotBlank()

    fun send() {
        val text = state.text.toString().trim()
        if (text.isEmpty() || !enabled || !sendEnabled) return
        if (onSend == null) {
            focusManager.clearFocus()
            return
        }
        state.clearText()
        onSend(text)
    }
    DockRowLayout(modifier) {
        val typing = focused || (state.text.isNotEmpty() && closePanel == null)
        // One cross for both: pressing it with a mouse takes the field's focus, and must not swap the button under the press.
        if (typing || closePanel != null) {
            DockRoundButton(
                icon = Res.drawable.ic_x,
                label =
                    if (typing && state.text.isNotEmpty()) {
                        stringResource(Res.string.mobile_components_dock_clear)
                    } else {
                        stringResource(Res.string.mobile_components_bottom_sheet_close)
                    },
                onClick = {
                    if (closePanel != null && state.text.isEmpty()) {
                        focusManager.clearFocus()
                        closePanel()
                    } else if (typing || closePanel == null) {
                        state.clearText()
                        focusManager.clearFocus()
                    } else {
                        closePanel()
                    }
                },
            )
        } else {
            DockLeftPlace(onOptions)
        }
        DockField(
            state = state,
            placeholder = placeholder,
            enabled = enabled,
            singleLine = singleLine,
            maxLength = maxLength,
            onlyFinds = onSend == null,
            focused = focused,
            interactionSource = interactionSource,
            onSend = ::send,
            modifier = if (focusOnOpen) Modifier.focusOnceOpen(focusTaken) else Modifier,
        )
        if (hasText && onSend != null) {
            DockRoundButton(
                icon = sendIcon,
                label = sendLabel.orEmpty(),
                onClick = ::send,
                main = true,
                enabled = enabled && sendEnabled,
            )
        } else if (!hasText && fullForm != null) {
            DockRoundButton(icon = fullForm.icon, label = fullForm.label, onClick = fullForm.onClick, main = true, enabled = enabled)
        } else if (!hasText && secondary != null) {
            DockRoundButton(icon = secondary.icon, label = secondary.label, onClick = secondary.onClick, count = secondary.count)
        }
    }
}

/**
 * The dock's row for writing in a [field] of the screen's own, such as a message that names members. The field
 * takes the modifier it is given and the look of [dockField]. Options sit at the left, also while the
 * member types, or a cross that does [onStop], such as ending a reply; at the right is the [main] action, orange, such as Send.
 * While there is none, as with nothing written yet, the [secondary] one has its spot, in grey. While not [actionEnabled] either is
 * greyed. A [note] over the row says what the text is for, such as the message it answers.
 */
@Composable
fun DockWritingRow(
    main: DockAction?,
    modifier: Modifier = Modifier,
    secondary: DockAction? = null,
    onStop: DockAction? = null,
    onOptions: (() -> Unit)? = null,
    actionEnabled: Boolean = true,
    note: (@Composable () -> Unit)? = null,
    field: @Composable (Modifier) -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        note?.invoke()
        DockRowLayout(Modifier) {
            if (onStop != null && LocalDockClose.current == null) {
                DockRoundButton(icon = onStop.icon, label = onStop.label, onClick = onStop.onClick)
            } else {
                DockLeftPlace(onOptions)
            }
            field(Modifier.weight(1f))
            (main ?: secondary)?.let { action ->
                DockRoundButton(
                    icon = action.icon,
                    label = action.label,
                    onClick = action.onClick,
                    main = main != null,
                    enabled = actionEnabled,
                )
            }
        }
    }
}

/**
 * The dock's row of a screen that only asks where to send something: a cross at the left that drops it ([onClose]),
 * a field for a few words with it, and the orange arrow, which sends without any words too while [sendEnabled]. The
 * field may take several lines, so the keyboard's Enter starts a new one.
 */
@Composable
fun DockMessageRow(
    state: TextFieldState,
    placeholder: String,
    onClose: () -> Unit,
    sendLabel: String,
    onSend: () -> Unit,
    modifier: Modifier = Modifier,
    sendEnabled: Boolean = true,
    enabled: Boolean = true,
    maxLength: Int? = null,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    DockRowLayout(modifier) {
        DockRoundButton(Res.drawable.ic_x, stringResource(Res.string.mobile_components_bottom_sheet_close), onClose)
        DockField(
            state = state,
            placeholder = placeholder,
            enabled = enabled,
            singleLine = false,
            maxLength = maxLength,
            onlyFinds = false,
            focused = focused,
            interactionSource = interactionSource,
            onSend = onSend,
            modifier = Modifier,
        )
        DockRoundButton(icon = Res.drawable.ic_arrow_up, label = sendLabel, onClick = onSend, main = true, enabled = sendEnabled)
    }
}

/**
 * The dock's row where there is nothing to type: options at the left, one wide button with what is done most
 * here, and at the right, in grey, the [secondary] act or none. The button is orange as the [main] action, and grey where
 * it only opens something, such as Edit, leads back or tidies (docs/mobile-app/ui-guidelines.md, section 2). In an open panel the left place is a
 * cross, unless the panel's own row has options of its own, as an event's details do. A [destructive] button is red
 * and names the act. While [busy] it waits with a spinner. [choices] that need words, two at most, are grey wide buttons
 * above it, and wait too. Where the button itself only closes the panel, it needs no cross: [hasCross] is false. A screen
 * that is one choice of its own, such as a photo's crop, has a cross with no panel open: [onCancel] leaves it. While
 * [announced], as once it says "Copied", its text is read out.
 */
@Composable
fun DockButtonRow(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: DrawableResource? = null,
    onOptions: (() -> Unit)? = null,
    secondary: DockAction? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    busy: Boolean = false,
    choices: List<DockChoice> = emptyList(),
    hasCross: Boolean = true,
    onCancel: (() -> Unit)? = null,
    announced: Boolean = false,
    main: Boolean = true,
) {
    val waiting = staysBusyAsPanelCloses(busy)
    choices.forEach { choice ->
        WideButton(
            text = choice.label,
            onClick = choice.onClick,
            enabled = !waiting,
            modifier = Modifier.padding(start = NhaSpacing.space2, top = NhaSpacing.space2, end = NhaSpacing.space2),
        )
    }
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val active = enabled && !waiting
    // A greyed button says why it can't be used, so its words stay readable.
    val content =
        when {
            !active -> colors.mutedForeground
            main || destructive -> colors.brandForeground
            else -> colors.foreground
        }
    val background =
        when {
            main || destructive || !active -> mainColor(colors, active, pressed, destructive)
            pressed -> colors.accentPressed
            else -> DesignLook.fill
        }
    DockRowLayout(modifier) {
        if (onCancel != null) {
            DockRoundButton(Res.drawable.ic_x, stringResource(Res.string.mobile_components_bottom_sheet_close), onCancel)
        } else if (hasCross) {
            DockLeftPlace(onOptions)
        }
        UnstyledButton(
            onClick = onClick,
            enabled = active,
            role = Role.Button,
            interactionSource = interactionSource,
            contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1),
            modifier =
                Modifier
                    .weight(1f)
                    .heightIn(min = NhaSpacing.controlLg)
                    .nhaFocusRing(interactionSource, ControlShape)
                    .clip(ControlShape)
                    .background(background)
                    .semantics { if (announced) liveRegion = LiveRegionMode.Polite },
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (waiting) {
                    Spinner()
                } else if (icon != null) {
                    Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = content)
                }
                Text(
                    text = text,
                    style = DesignLook.rowTitle,
                    fontWeight = NhaFontWeight.weightSemibold,
                    color = content,
                    textAlign = TextAlign.Center,
                )
            }
        }
        if (secondary != null) {
            DockRoundButton(
                icon = secondary.icon,
                label = secondary.label,
                onClick = secondary.onClick,
                count = secondary.count,
                busy = secondary.busy,
            )
        }
    }
}

/** The dock's row when a screen couldn't load and has nothing cached to show: "Try again" is the wide button. */
@Composable
fun DockTryAgainRow(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onOptions: (() -> Unit)? = null,
    busy: Boolean = false,
    text: String = stringResource(Res.string.mobile_states_try_again),
) {
    DockButtonRow(
        text = text,
        onClick = onClick,
        modifier = modifier,
        icon = Res.drawable.ic_refresh_cw,
        onOptions = onOptions,
        busy = busy,
    )
}

/**
 * The dock's row while the app works by itself (docs/mobile-app/ui-guidelines.md, section 7): the field is grey and
 * says in its [text] what the member can do meanwhile, and a cross stops the work ([onStop]) where it can be stopped.
 */
@Composable
fun DockWorkingRow(
    text: String,
    modifier: Modifier = Modifier,
    onStop: (() -> Unit)? = null,
) {
    DockRowLayout(modifier) {
        if (onStop != null) {
            DockRoundButton(Res.drawable.ic_x, stringResource(Res.string.mobile_components_bottom_sheet_close), onStop)
        }
        Box(
            modifier = Modifier.weight(1f).dockField(focused = false).padding(DockFieldPadding),
            contentAlignment = Alignment.CenterStart,
        ) {
            Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground)
        }
    }
}

/**
 * The dock's row while what decides it loads and it isn't known which row that will be: grey, and once that is slow with
 * [getting] in it. Never an orange button that loading then takes away (docs/mobile-app/ui-guidelines.md, section 7).
 */
@Composable
internal fun DockGettingRow(
    getting: StringResource,
    modifier: Modifier = Modifier,
) = DockWorkingRow(text = if (loadIsSlow()) stringResource(getting) else "", modifier = modifier)

/** The corners of the dock's controls: concentric with the dock's own, 8 dp in. */
internal val ControlShape = RoundedCornerShape(NhaRadius.dock - NhaSpacing.space2)

/** The look of a field in the dock's middle: grey, or while [focused] the page's colour in a clear outline. */
@Composable
internal fun Modifier.dockField(focused: Boolean): Modifier {
    val colors = NhaTheme.colors
    return heightIn(min = NhaSpacing.controlLg)
        .background(if (focused) colors.page else DesignLook.fill, ControlShape)
        .then(if (focused) Modifier.border(NhaSpacing.space0Point5, colors.foreground, ControlShape) else Modifier)
}

/** From the edge of a field in the dock's middle to its text. */
internal val DockFieldPadding = PaddingValues(horizontal = NhaSpacing.space4Point5, vertical = NhaSpacing.space2)

/**
 * The hint in an empty field of the dock, always on one line, so large text doesn't make the dock higher: one that
 * doesn't fit gets smaller, down to its size at the default font scale, then ends in an ellipsis.
 */
@Composable
internal fun DockHint(text: String) {
    val style = NhaTheme.typography.body
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    BoxWithConstraints {
        val fitting =
            remember(text, style, density, constraints.maxWidth, measurer) {
                val width = measurer.measure(text, style, softWrap = false, maxLines = 1).size.width
                with(density) {
                    // In pixels, as Android scales large sp less than small ones.
                    val full = style.fontSize.toPx()
                    val atDefaultScale = style.fontSize.value.dp
                    val smallest = minOf(atDefaultScale.toPx(), full)
                    val fits = full * constraints.maxWidth / width.coerceAtLeast(1)
                    fits.coerceIn(smallest, full).toSp()
                }
            }
        Text(
            text = text,
            style = style.copy(fontSize = fitting),
            // A quieter hint falls short of 4.5:1 on the dock's fill in dark.
            color = NhaTheme.colors.mutedForeground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
internal fun DockRowLayout(
    modifier: Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier = modifier.fillMaxWidth().padding(NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.Bottom,
        content = content,
    )
}

/** Whether the row is the open panel's own, whose options are the panel's rather than the screen's. */
internal val LocalDockPanelRow = compositionLocalOf { false }

/** Whether the row is a panel's that is on its way out. */
internal val LocalDockPanelCloses = compositionLocalOf { false }

/** A save that ends closes its panel: the button stays [busy] as it sinks, rather than turn orange again for a moment. */
@Composable
private fun staysBusyAsPanelCloses(busy: Boolean): Boolean {
    val closes = LocalDockPanelCloses.current
    var busyWhileOpen by remember { mutableStateOf(busy) }
    SideEffect { if (!closes) busyWhileOpen = busy }
    return busy || (closes && busyWhileOpen)
}

/** The left place: a cross while a panel is open, unless its own row has options; else the options, or nothing on a screen with none. */
@Composable
internal fun DockLeftPlace(onOptions: (() -> Unit)?) {
    val closePanel = LocalDockClose.current
    if (closePanel != null && (onOptions == null || !LocalDockPanelRow.current)) {
        DockRoundButton(Res.drawable.ic_x, stringResource(Res.string.mobile_components_bottom_sheet_close), closePanel)
    } else if (onOptions != null) {
        DockRoundButton(Res.drawable.ic_ellipsis, stringResource(Res.string.mobile_components_menu_more), onOptions)
    }
}

/** A round 48 dp button in the dock's left or right place: grey, or orange as the [main] action, with a [count] on its corner. */
@Composable
internal fun DockRoundButton(
    icon: DrawableResource,
    label: String,
    onClick: () -> Unit,
    main: Boolean = false,
    enabled: Boolean = true,
    count: Int = 0,
    busy: Boolean = false,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val background =
        when {
            main -> mainColor(colors, enabled, pressed, destructive = false)
            pressed -> colors.accentPressed
            else -> DesignLook.fill
        }
    val content =
        when {
            !enabled -> colors.disabledForeground
            main -> colors.brandForeground
            else -> colors.foreground
        }
    Box {
        UnstyledButton(
            onClick = onClick,
            enabled = enabled && !busy,
            role = Role.Button,
            interactionSource = interactionSource,
            contentPadding = PaddingValues(NhaSpacing.space0),
            modifier =
                Modifier
                    .size(NhaSpacing.controlLg)
                    .nhaFocusRing(interactionSource, CircleShape)
                    .clip(CircleShape)
                    .background(background)
                    .semantics { if (count > 0) stateDescription = count.toString() },
        ) {
            if (busy) Spinner(contentDescription = label) else Icon(icon = icon, contentDescription = label, tint = content)
        }
        // The button says the number, so it isn't read twice.
        if (count > 0) {
            Box(Modifier.align(Alignment.TopEnd).growingOutwards().clearAndSetSemantics {}) { Count(count = count, isNew = false) }
        }
    }
}

/** Keeps the middle of a count where a small one has it, so large text grows it away from the icon as much as over it. */
private fun Modifier.growingOutwards(): Modifier =
    layout { measurable, constraints ->
        val count = measurable.measure(constraints)
        val small = NhaSpacing.space5.roundToPx()
        layout(small, small) { count.placeRelative((small - count.width) / 2, (small - count.height) / 2) }
    }

private fun mainColor(
    colors: NhaColors,
    enabled: Boolean,
    pressed: Boolean,
    destructive: Boolean,
): Color =
    when {
        !enabled -> colors.accentPressed
        destructive -> if (pressed) colors.destructivePressed else colors.destructive
        else -> if (pressed) colors.brandPressed else colors.brand
    }

/** Takes the focus when the screen opens, not when the member comes back to it. */
@Composable
private fun Modifier.focusOnceOpen(focusTaken: MutableState<Boolean>): Modifier {
    val focus = remember { FocusRequester() }
    var taken by focusTaken
    LaunchedEffect(focus) {
        if (!taken) focus.requestFocus()
        taken = true
    }
    return focusRequester(focus)
}

@Composable
private fun RowScope.DockField(
    state: TextFieldState,
    placeholder: String,
    enabled: Boolean,
    singleLine: Boolean,
    maxLength: Int?,
    onlyFinds: Boolean,
    focused: Boolean,
    interactionSource: MutableInteractionSource,
    onSend: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    UnstyledTextField(
        state = state,
        enabled = enabled,
        accessibilityLabel = placeholder,
        interactionSource = interactionSource,
        cursorBrush = SolidColor(colors.indicator),
        selectionColors = TextSelectionColors(handleColor = colors.indicator, backgroundColor = colors.ringHalo),
        textStyle = typography.body,
        textColor = colors.foreground,
        lineLimits =
            if (singleLine) TextFieldLineLimits.SingleLine else TextFieldLineLimits.MultiLine(maxHeightInLines = MAX_FIELD_LINES),
        keyboardOptions =
            KeyboardOptions(
                capitalization = KeyboardCapitalization.Sentences,
                imeAction =
                    when {
                        onlyFinds -> ImeAction.Search
                        singleLine -> ImeAction.Send
                        else -> ImeAction.Default
                    },
            ),
        onKeyboardAction = { performDefault -> if (singleLine) onSend() else performDefault() },
        inputTransformation = maxLength?.let { InputTransformation.maxLength(it) },
        modifier =
            modifier
                .weight(1f)
                .dockField(focused),
    ) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.controlLg)
                    .padding(DockFieldPadding),
            contentAlignment = Alignment.CenterStart,
        ) {
            // Not the input's own placeholder, which a field of a single line keeps on one line.
            if (state.text.isEmpty()) {
                DockHint(placeholder)
            }
            TextInput(modifier = Modifier.fillMaxWidth())
        }
    }
}
