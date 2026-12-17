package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_arrow_right
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.notes_checklist_delete
import com.nothomealone.resources.notes_checklist_indent
import com.nothomealone.resources.notes_checklist_item_text
import com.nothomealone.resources.notes_checklist_more
import com.nothomealone.resources.notes_checklist_move_down
import com.nothomealone.resources.notes_checklist_move_up
import com.nothomealone.resources.notes_checklist_new_item
import com.nothomealone.resources.notes_checklist_outdent
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** One level of indent (`.notes-item.ind`, 54 dp from 16): the box and the gap after it. */
private val IndentStep: Dp = NhaSpacing.space6 + NhaSpacing.space3Point5

/**
 * The row's start: the box sits in a 48 dp target, so 4 dp here and 2 dp after it put the 24 dp box 16 dp in
 * and the text 14 dp after it, as `.notes-item`'s padding and gap.
 */
private val RowStart: Dp = NhaSpacing.space1
private val BoxGap: Dp = NhaSpacing.space0Point5

/** Limits what is typed to an item's 200 characters. */
private val ItemTextLimit = InputTransformation.maxLength(CHECKLIST_ITEM_TEXT_MAX_LENGTH)

/** How an item's box shows. */
internal enum class ItemBox {
    /** Its tick, which the row sets. */
    Tick,

    /** Its tick, read-only: view only. */
    ReadOnly,

    /** A dashed empty box: a draft's item, ticked once the note is made. */
    Draft,
}

/**
 * One checklist item (design 8.4, `.notes-item`): a 24 dp box in a row at least 48 dp high, indented one step
 * per [indent] level, then its text, struck through and muted once [ticked]. With [onTick] the whole row ticks
 * it, a checkbox to screen readers, but its text, which [onEdit] turns into an input while [editing]; without,
 * the whole row edits. [onLongPress] opens the item's sheet. While editing, [onKey] gets the keys the checklist
 * acts on and the soft keyboard's action key as Enter, answering whether it acted, and [onLeave] what was typed
 * once the input loses the focus or goes with it; [onTextChange], for a draft, each change as it is typed. The
 * input takes the focus as editing starts.
 */
@Composable
internal fun ChecklistItemRow(
    text: String,
    indent: Int,
    ticked: Boolean,
    box: ItemBox,
    tag: String,
    offline: Boolean,
    editing: Boolean,
    onTick: ((Boolean) -> Unit)?,
    onEdit: (() -> Unit)?,
    onLongPress: (() -> Unit)?,
    onKey: (ChecklistKey, CharSequence) -> Boolean,
    onLeave: (String) -> Unit,
    modifier: Modifier = Modifier,
    onTextChange: ((String) -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val moreLabel = stringResource(Res.string.notes_checklist_more, text)
    val editLabel = stringResource(Res.string.notes_checklist_item_text)
    val rowClick = onTick?.let { tick -> { tick(!ticked) } } ?: onEdit
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val rowModifier =
        if (rowClick != null || onLongPress != null) {
            // The pressed fill is its indication, as the app's rows shade theirs.
            Modifier
                .background(if (pressed) colors.accentPressed else Color.Transparent)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = if (onTick != null) Role.Checkbox else Role.Button,
                    onLongClickLabel = moreLabel,
                    onLongClick = onLongPress,
                    onClick = rowClick ?: {},
                ).semantics {
                    if (onTick != null) {
                        toggleableState = ToggleableState(ticked)
                        // The text is a button of its own, to edit it; the box is named by it here.
                        if (onEdit != null) contentDescription = text
                    }
                }
        } else {
            Modifier
        }
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .testTag(tag)
                .then(rowModifier)
                .padding(start = RowStart + IndentStep * indent, end = NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            checked = ticked && box != ItemBox.Draft,
            onCheckedChange = { onTick?.invoke(it) },
            label = text,
            enabled = box == ItemBox.Tick,
            queued = box == ItemBox.Draft,
            showLabel = false,
            // The row is the checkbox to screen readers; the box still ticks on a tap of its own.
            modifier = Modifier.clearAndSetSemantics {}.offlineDisabled(offline && box == ItemBox.Tick),
        )
        Spacer(modifier = Modifier.width(BoxGap))
        if (editing) {
            ItemTextField(
                state = rememberTextFieldState(text),
                placeholder = null,
                contentDescription = editLabel,
                focusRequest = Unit,
                onKey = onKey,
                onLeave = onLeave,
                onTextChange = onTextChange,
                modifier = Modifier.weight(1f).testTag("$tag-input"),
            )
        } else {
            // Only the text edits, so the rest of the row is left to tick.
            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                val textModifier =
                    if (onEdit != null && onTick != null) {
                        Modifier.combinedClickable(
                            interactionSource = null,
                            indication = null,
                            onClickLabel = editLabel,
                            onLongClickLabel = moreLabel,
                            onLongClick = onLongPress,
                            onClick = onEdit,
                        )
                    } else {
                        Modifier
                    }
                Text(
                    text = text.ifEmpty { stringResource(Res.string.notes_checklist_new_item) },
                    style = NhaTheme.typography.body,
                    color =
                        when {
                            text.isEmpty() -> colors.subtleForeground
                            ticked -> colors.subtleForeground
                            else -> colors.foreground
                        },
                    textDecoration = if (ticked) TextDecoration.LineThrough else null,
                    modifier = textModifier.padding(vertical = NhaSpacing.space2).testTag("$tag-text"),
                )
            }
        }
    }
}

/**
 * The input for a new item (`.notes-item` with the plus): "Add an item" at the end of the list, or under an
 * item as Enter there opens it, at [startIndent], which Tab and Shift+Tab change. Enter calls [onEnter] and
 * losing the focus [onLeave], each with the input's state to clear once its text is sent; Backspace while
 * empty calls [onBackspaceEmpty]. Each new [focusRequest] but null puts the focus in it.
 */
@Composable
internal fun NewItemRow(
    startIndent: Int,
    focusRequest: Any?,
    tag: String,
    onEnter: (TextFieldState, indent: Int) -> Unit,
    onLeave: (TextFieldState, indent: Int) -> Unit,
    modifier: Modifier = Modifier,
    onBackspaceEmpty: (() -> Unit)? = null,
    offline: Boolean = false,
) {
    var indent by remember { mutableIntStateOf(startIndent) }
    val state = rememberTextFieldState()
    val label = stringResource(Res.string.notes_checklist_new_item)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .offlineDisabled(offline)
                .padding(start = NhaSpacing.space4 + IndentStep * indent, end = NhaSpacing.space4),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_plus, contentDescription = null, tint = NhaTheme.colors.mutedForeground)
        ItemTextField(
            state = state,
            placeholder = label,
            contentDescription = label,
            focusRequest = focusRequest,
            onKey = { key, text ->
                // A new item can't move; its Enter is its own.
                when (
                    checklistKeyAction(
                        key,
                        text,
                        indent,
                        canAdd = true,
                        canMoveUp = false,
                        canMoveDown = false,
                        onBackspaceEmpty != null,
                    )
                ) {
                    is ChecklistKeyAction.AddBelow -> false
                    ChecklistKeyAction.DeleteEmpty -> true.also { onBackspaceEmpty?.invoke() }
                    ChecklistKeyAction.Indent -> true.also { indent++ }
                    ChecklistKeyAction.Outdent -> true.also { indent-- }
                    else -> false
                }
            },
            onEnter = { onEnter(state, indent) },
            onLeave = { onLeave(state, indent) },
            modifier = Modifier.weight(1f).testTag(tag),
        )
    }
}

/**
 * An item's text as an input, plain as the row's text: body text, one line, at most 200 characters, the
 * keyboard's action key as Enter. [onEnter], when given, takes Enter; else [onKey] does, as it does the other
 * keys. Each new [focusRequest] but null puts the focus in it. [onLeave] gets what was typed once the focus
 * leaves, or once the input goes while it has the focus, as when another item's text is tapped.
 */
@Composable
private fun ItemTextField(
    state: TextFieldState,
    placeholder: String?,
    contentDescription: String,
    focusRequest: Any?,
    onKey: (ChecklistKey, CharSequence) -> Boolean,
    onLeave: (String) -> Unit,
    modifier: Modifier = Modifier,
    onEnter: (() -> Unit)? = null,
    onTextChange: ((String) -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val requester = remember { FocusRequester() }
    // Plain, not state: read as the input goes, and as the focus changes, never to draw.
    val focus = remember { FocusHeld() }
    val currentOnLeave by rememberUpdatedState(onLeave)

    fun leave() {
        if (!focus.held) return
        focus.held = false
        currentOnLeave(state.text.toString())
    }

    fun enter() {
        if (onEnter != null) onEnter() else onKey(ChecklistKey.Enter, state.text)
    }
    LaunchedEffect(focusRequest) {
        if (focusRequest != null) requester.requestFocus()
    }
    DisposableEffect(state) { onDispose(::leave) }
    if (onTextChange != null) {
        LaunchedEffect(state) { snapshotFlow { state.text.toString() }.collect(onTextChange) }
    }
    BasicTextField(
        state = state,
        modifier =
            modifier
                .focusRequester(requester)
                .onFocusChanged { change -> if (change.isFocused) focus.held = true else leave() }
                .onPreviewKeyEvent { event ->
                    when (val key = event.checklistKey()) {
                        null -> false
                        ChecklistKey.Enter -> true.also { enter() }
                        else -> onKey(key, state.text)
                    }
                }.semantics { this.contentDescription = contentDescription },
        inputTransformation = ItemTextLimit,
        textStyle = NhaTheme.typography.body.copy(color = colors.foreground),
        cursorBrush = SolidColor(colors.indicator),
        lineLimits = TextFieldLineLimits.SingleLine,
        // Next, not Done: the action key adds the next item, as Enter does.
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
        onKeyboardAction = { enter() },
        decorator = { field ->
            Box(modifier = Modifier.padding(vertical = NhaSpacing.space2), contentAlignment = Alignment.CenterStart) {
                if (placeholder != null && state.text.isEmpty()) {
                    Text(text = placeholder, style = NhaTheme.typography.body, color = colors.mutedForeground, maxLines = 1)
                }
                field()
            }
        },
    )
}

private class FocusHeld {
    var held = false
}

/** Puts [sent] back in a new item's input once its add failed, unless something was typed there since. */
internal fun TextFieldState.restore(sent: String) {
    if (text.isEmpty()) setTextAndPlaceCursorAtEnd(sent)
}

/** The key a hardware keyboard's [KeyEvent] is to the checklist, on its press. */
private fun KeyEvent.checklistKey(): ChecklistKey? {
    if (type != KeyEventType.KeyDown) return null
    return when {
        key == Key.Enter || key == Key.NumPadEnter -> ChecklistKey.Enter
        key == Key.Backspace -> ChecklistKey.Backspace
        key == Key.Tab -> if (isShiftPressed) ChecklistKey.ShiftTab else ChecklistKey.Tab
        isAltPressed && key == Key.DirectionUp -> ChecklistKey.AltUp
        isAltPressed && key == Key.DirectionDown -> ChecklistKey.AltDown
        else -> null
    }
}

/** What an item's sheet offers: each null where it doesn't apply, so its row doesn't show. */
internal class ItemSheetActions(
    val onIndent: (() -> Unit)?,
    val onOutdent: (() -> Unit)?,
    val onMoveUp: (() -> Unit)?,
    val onMoveDown: (() -> Unit)?,
    val onDelete: (() -> Unit)?,
)

/**
 * An item's sheet (design 8.4), as its long-press opens it, titled with its text: Indent or Outdent, whichever
 * applies, Move up, Move down and Delete, each shown only where it applies. A row runs its action through
 * [run], the offline guard for a saved checklist, and closes the sheet. While [offline] the rows show
 * disabled. Rows are tagged `checklist-action-indent`, `-outdent`, `-move-up`, `-move-down` and `-delete`.
 */
@Composable
internal fun ChecklistItemSheet(
    state: BottomSheetState,
    title: String,
    actions: ItemSheetActions?,
    offline: Boolean,
    run: (() -> Unit) -> Unit,
) {
    val scope = rememberCoroutineScope()

    fun act(action: () -> Unit) =
        run {
            action()
            scope.launch { state.hide() }
        }
    BottomSheet(state = state, onDismiss = {}, title = title) {
        if (actions != null) {
            Column(modifier = Modifier.fillMaxWidth()) {
                actions.onIndent?.let {
                    SheetRow(Res.drawable.ic_arrow_right, stringResource(Res.string.notes_checklist_indent), "indent", offline) { act(it) }
                }
                actions.onOutdent?.let {
                    SheetRow(Res.drawable.ic_arrow_left, stringResource(Res.string.notes_checklist_outdent), "outdent", offline) { act(it) }
                }
                actions.onMoveUp?.let {
                    SheetRow(Res.drawable.ic_chevron_up, stringResource(Res.string.notes_checklist_move_up), "move-up", offline) { act(it) }
                }
                actions.onMoveDown?.let {
                    SheetRow(Res.drawable.ic_chevron_down, stringResource(Res.string.notes_checklist_move_down), "move-down", offline) {
                        act(it)
                    }
                }
                actions.onDelete?.let {
                    SheetRow(
                        icon = Res.drawable.ic_trash_2,
                        title = stringResource(Res.string.notes_checklist_delete),
                        tag = "delete",
                        offline = offline,
                        tone = NhaTheme.colors.destructiveText,
                    ) { act(it) }
                }
            }
        }
    }
}

/** A row of the item's sheet (`.sheet .row`), as the note's actions' rows. */
@Composable
private fun SheetRow(
    icon: DrawableResource,
    title: String,
    tag: String,
    offline: Boolean,
    tone: Color? = null,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .testTag("checklist-action-$tag")
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent)
                .offlineDisabled(offline),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = icon, contentDescription = null, tint = tone ?: colors.mutedForeground)
            Text(text = title, style = NhaTheme.typography.body, color = tone ?: colors.foreground, modifier = Modifier.weight(1f))
        }
    }
}
