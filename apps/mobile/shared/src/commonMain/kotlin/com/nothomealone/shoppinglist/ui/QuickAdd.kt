package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_sliders_horizontal
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.shopping_list_list_add_item
import com.nothomealone.resources.shopping_list_quick_add_clear
import com.nothomealone.resources.shopping_list_quick_add_more_details
import com.nothomealone.resources.shopping_list_suggestions_favourite
import com.nothomealone.resources.shopping_list_suggestions_label
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.suggestionsFor
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/** The test tag of [QuickAdd]'s suggestions. */
const val QUICK_ADD_SUGGESTIONS_TAG = "quick-add-suggestions"

/**
 * Quick add (design 6.3), pinned under the top bar: "Add an item", whose Send key adds what is typed and
 * a tapped suggestion adds it with its category, unit and last amount; either way the field clears and
 * keeps focus for the next item. While it has focus the suggestions drop down over the list under it
 * ([suggestionsFor]): the favourites first, starred, the letters typed in bold. A tap on the screen outside
 * them and quick add hides them ([hidesQuickAddSuggestionsOnTapOutside]) until the text changes or quick add
 * is tapped or focused again. The sliders call [onMoreDetails] with the name typed so far, for the item sheet;
 * X clears the field.
 */
@Composable
internal fun QuickAdd(
    state: QuickAddState,
    suggestions: List<Suggestion>,
    onAdd: (NewItem) -> Unit,
    onMoreDetails: (name: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val text = rememberTextFieldState()
    val focus = remember { FocusRequester() }
    var focused by remember { mutableStateOf(false) }
    var widthPx by remember { mutableIntStateOf(0) }
    LaunchedEffect(text) { snapshotFlow { text.text.toString() }.collect { state.suggestionsHidden = false } }

    fun add(item: NewItem) {
        onAdd(item)
        text.clearText()
        focus.requestFocus()
    }
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.background)
                .onSizeChanged { widthPx = it.width }
                .onGloballyPositioned { state.quickAddCoordinates = it },
    ) {
        QuickAddField(
            text = text,
            modifier =
                Modifier.focusRequester(focus).onFocusChanged {
                    if (it.isFocused && !focused) state.suggestionsHidden = false
                    focused = it.isFocused
                },
            onSend = {
                text.text
                    .trim()
                    .toString()
                    .takeIf { it.isNotEmpty() }
                    ?.let { add(NewItem(it)) }
            },
            onMoreDetails = { onMoreDetails(text.text.toString()) },
        )
        if (focused && !state.suggestionsHidden) {
            val typed = text.text.toString()
            Suggestions(
                suggestions = suggestionsFor(suggestions, typed),
                typed = typed,
                widthPx = widthPx,
                onChoose = { add(newItemOf(it)) },
            )
        }
    }
}

/** What [QuickAdd] and the screen holding it share: whether a tap outside hid the suggestions, and where quick add is. */
@Stable
internal class QuickAddState {
    var suggestionsHidden by mutableStateOf(false)
    var quickAddCoordinates: LayoutCoordinates? = null
    var screenCoordinates: LayoutCoordinates? = null

    /** Whether [position], in the screen's coordinates, is on quick add. */
    fun isOnQuickAdd(position: Offset): Boolean {
        val screen = screenCoordinates?.takeIf { it.isAttached } ?: return false
        val quickAdd = quickAddCoordinates?.takeIf { it.isAttached } ?: return false
        return screen.localBoundingBoxOf(quickAdd).contains(position)
    }
}

@Composable
internal fun rememberQuickAddState(): QuickAddState = remember { QuickAddState() }

/**
 * For the screen holding [QuickAdd]: a tap anywhere on it outside quick add hides the suggestions, and one on
 * quick add shows them again. It only watches the taps, which go on to what is under them. Not the Popup's own
 * dismissal: Android tells a popup of every touch outside its window, the keyboard's too, so each key pressed
 * would hide them.
 */
internal fun Modifier.hidesQuickAddSuggestionsOnTapOutside(state: QuickAddState): Modifier =
    onGloballyPositioned { state.screenCoordinates = it }
        .pointerInput(state) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                state.suggestionsHidden = !state.isOnQuickAdd(down.position)
            }
        }

@Composable
private fun QuickAddField(
    text: TextFieldState,
    modifier: Modifier,
    onSend: () -> Unit,
    onMoreDetails: () -> Unit,
) {
    Row(
        modifier =
            Modifier.fillMaxWidth().padding(
                start = NhaSpacing.space4,
                end = NhaSpacing.space2,
                top = NhaSpacing.space2,
                bottom = NhaSpacing.space2,
            ),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Input(
            state = text,
            modifier = modifier.weight(1f),
            placeholder = stringResource(Res.string.shopping_list_list_add_item),
            contentDescription = stringResource(Res.string.shopping_list_list_add_item),
            inputTransformation = InputTransformation.maxLength(ITEM_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            // Not the default action, which would close the keyboard: the next item goes in at once.
            onKeyboardAction = { onSend() },
        )
        if (text.text.isNotEmpty()) {
            IconButton(icon = Res.drawable.ic_x, contentDescription = stringResource(Res.string.shopping_list_quick_add_clear), onClick = {
                text.clearText()
            })
        }
        IconButton(
            icon = Res.drawable.ic_sliders_horizontal,
            contentDescription = stringResource(Res.string.shopping_list_quick_add_more_details),
            onClick = onMoreDetails,
        )
    }
}

/**
 * The suggestions in a raised panel just under quick add and as wide as it, over the list rather than pushing
 * it down; the field keeps its focus.
 */
@Composable
private fun Suggestions(
    suggestions: List<Suggestion>,
    typed: String,
    widthPx: Int,
    onChoose: (Suggestion) -> Unit,
) {
    if (suggestions.isEmpty()) return
    val label = stringResource(Res.string.shopping_list_suggestions_label)
    val bold = SpanStyle(fontWeight = NhaFontWeight.weightSemibold)
    val shape = RoundedCornerShape(NhaRadius.lg)
    val width = with(LocalDensity.current) { widthPx.toDp() }
    Popup(
        popupPositionProvider = BelowAnchor,
        properties = PopupProperties(focusable = false, dismissOnClickOutside = false),
    ) {
        Column(
            modifier =
                Modifier
                    .width(width)
                    .padding(horizontal = NhaSpacing.space2)
                    .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                    .background(NhaTheme.colors.popover, shape)
                    .padding(vertical = NhaSpacing.space1Point5)
                    .testTag(QUICK_ADD_SUGGESTIONS_TAG)
                    .semantics {
                        paneTitle = label
                        contentDescription = label
                    },
        ) {
            suggestions.forEach { suggestion ->
                SuggestionRow(
                    suggestion = suggestion,
                    label = matchedName(suggestion.name, typed, bold),
                    onClick = { onChoose(suggestion) },
                )
            }
        }
    }
}

/** Puts the popup's top on its anchor's bottom, at the anchor's start. */
private object BelowAnchor : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize,
    ): IntOffset = IntOffset(anchorBounds.left, anchorBounds.bottom)
}

/** A suggestion's row: its name with the typed letters bold, its category and last amount, and Favourite when starred. */
@Composable
private fun SuggestionRow(
    suggestion: Suggestion,
    label: AnnotatedString,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val category = stringResource(categoryName(suggestion.category))
    val amount = suggestion.lastQuantity?.let { amountText(it, suggestion.unit) }.orEmpty()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                // Tapping it must leave the focus in the field, which keeps the suggestions open.
                .focusProperties { canFocus = false }
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(text = label, style = NhaTheme.typography.body, color = colors.foreground)
                Text(
                    text = listOf(category, amount).filter { it.isNotEmpty() }.joinToString(" · "),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                )
            }
            if (suggestion.favourite) {
                Badge(
                    text = stringResource(Res.string.shopping_list_suggestions_favourite),
                    tone = BadgeTone.Accent,
                    icon = Res.drawable.ic_star,
                )
            }
        }
    }
}

/** Where [typed], trimmed and whatever the case, first appears in [name]; null when it is empty or doesn't. */
fun matchRange(
    name: String,
    typed: String,
): IntRange? {
    val wanted = typed.trim()
    if (wanted.isEmpty()) return null
    val start = name.indexOf(wanted, ignoreCase = true)
    return if (start < 0) null else start until start + wanted.length
}

/** [name] with the letters typed in [style], as the suggestions show it (design 6.3). */
fun matchedName(
    name: String,
    typed: String,
    style: SpanStyle,
): AnnotatedString {
    val range = matchRange(name, typed) ?: return AnnotatedString(name)
    return buildAnnotatedString {
        append(name.substring(0, range.first))
        withStyle(style) { append(name.substring(range)) }
        append(name.substring(range.last + 1))
    }
}
