package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.withStyle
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
import com.nothomealone.settings.RowDivider
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.suggestionsFor
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * Quick add (design 6.3), pinned under the top bar: "Add an item", whose Send key adds what is typed and
 * a tapped suggestion adds it with its category, unit and last amount; either way the field clears and
 * keeps focus for the next item. While it has focus the suggestions open under it ([suggestionsFor]): the
 * favourites first, starred, the letters typed in bold. The sliders call [onMoreDetails] with the name
 * typed so far, for the item sheet; X clears the field.
 */
@Composable
internal fun QuickAdd(
    suggestions: List<Suggestion>,
    onAdd: (NewItem) -> Unit,
    onMoreDetails: (name: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val text = rememberTextFieldState()
    val focus = remember { FocusRequester() }
    var focused by remember { mutableStateOf(false) }

    fun add(item: NewItem) {
        onAdd(item)
        text.clearText()
        focus.requestFocus()
    }
    Column(modifier = modifier.fillMaxWidth().background(NhaTheme.colors.background)) {
        QuickAddField(
            text = text,
            modifier = Modifier.focusRequester(focus).onFocusChanged { focused = it.isFocused },
            onSend = {
                text.text
                    .trim()
                    .toString()
                    .takeIf { it.isNotEmpty() }
                    ?.let { add(NewItem(it)) }
            },
            onMoreDetails = { onMoreDetails(text.text.toString()) },
        )
        if (focused) {
            val typed = text.text.toString()
            Suggestions(suggestions = suggestionsFor(suggestions, typed), typed = typed, onChoose = { add(newItemOf(it)) })
        }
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

@Composable
private fun Suggestions(
    suggestions: List<Suggestion>,
    typed: String,
    onChoose: (Suggestion) -> Unit,
) {
    if (suggestions.isEmpty()) return
    val bold = SpanStyle(fontWeight = NhaFontWeight.weightSemibold)
    Column(modifier = Modifier.fillMaxWidth().background(NhaTheme.colors.card)) {
        suggestions.forEachIndexed { index, suggestion ->
            if (index > 0) RowDivider()
            SuggestionRow(suggestion = suggestion, label = matchedName(suggestion.name, typed, bold), onClick = { onChoose(suggestion) })
        }
    }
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
