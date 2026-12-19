package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.shopping_list_list_new_badge
import com.nothomealone.resources.shopping_list_list_saving
import com.nothomealone.resources.shopping_list_offline_waiting
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * An item's row (design 6.2, 6.5, 6.7), for the list and shopping mode: the round checkbox in a 48 dp
 * target at its start, dashed while the member's change to the item [ShownItem.waiting] to be sent; then
 * the name, struck through once bought, the amount and the note, and "Waiting to be sent" with the clock.
 * The checkbox ticks the item while [mayTick], and is shown but off otherwise; while the member's tick or
 * untick [ShownItem.saving] a spinner takes its place. The rest of the row calls [onOpen], for the item's sheet.
 *
 * Shopping mode's rows are [ItemRowSize.Large] (64 dp, 18 sp names), and one is [isNew] for an item another
 * member added since the mode opened: tinted, with "New" at its end (design 6.6).
 */
@Composable
internal fun ItemRow(
    shown: ShownItem,
    mayTick: Boolean,
    onSetBought: (Boolean) -> Unit,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    size: ItemRowSize = ItemRowSize.Default,
    isNew: Boolean = false,
) {
    val item = shown.item
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .background(if (isNew) NhaTheme.colors.brandSubtle else Color.Transparent)
                .heightIn(min = size.minHeight)
                .padding(start = NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (shown.saving) {
            Box(modifier = Modifier.minimumTouchTarget(), contentAlignment = Alignment.Center) {
                Spinner(contentDescription = stringResource(Res.string.shopping_list_list_saving, item.name))
            }
        } else {
            Checkbox(
                checked = item.bought,
                onCheckedChange = onSetBought,
                label = item.name,
                shape = CheckboxShape.Round,
                queued = shown.waiting,
                enabled = mayTick,
                showLabel = false,
            )
        }
        ItemRowButton(onClick = onOpen, minHeight = size.minHeight, modifier = Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                ItemRowText(shown = shown, nameStyle = size.nameStyle(), modifier = Modifier.weight(1f))
                if (isNew) Badge(text = stringResource(Res.string.shopping_list_list_new_badge), tone = BadgeTone.Accent)
            }
        }
    }
}

/** How large an [ItemRow] is: the list's, or shopping mode's for a phone held in one hand. */
internal enum class ItemRowSize(
    val minHeight: Dp,
) {
    /** The list's: 56 dp, the name as body text. */
    Default(NhaSpacing.space14),

    /** Shopping mode's: 64 dp, the name 18 sp. */
    Large(NhaSpacing.space16),
    ;

    @Composable
    fun nameStyle(): TextStyle =
        when (this) {
            Default -> NhaTheme.typography.body
            Large -> NhaTheme.typography.body.copy(fontSize = NhaFontSize.textLg, fontWeight = FontWeight.W500)
        }
}

@Composable
private fun ItemRowText(
    shown: ShownItem,
    nameStyle: TextStyle,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val item = shown.item
    val detail = listOf(amountText(item.quantity, item.unit), item.note.orEmpty()).filter { it.isNotEmpty() }.joinToString(" · ")
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
        Text(
            text = item.name,
            style = nameStyle,
            color = if (item.bought) colors.mutedForeground else colors.foreground,
            textDecoration = if (item.bought) TextDecoration.LineThrough else null,
        )
        if (detail.isNotEmpty()) {
            Text(text = detail, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
        }
        if (shown.waiting) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1), verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    icon = Res.drawable.ic_clock,
                    contentDescription = null,
                    size = NhaSpacing.space3Point5,
                    tint = colors.subtleForeground,
                )
                Text(
                    text = stringResource(Res.string.shopping_list_offline_waiting),
                    style = NhaTheme.typography.caption,
                    color = colors.subtleForeground,
                )
            }
        }
    }
}

/** The row's part after the checkbox: a button that shades while pressed, as a ListRow's. */
@Composable
private fun ItemRowButton(
    onClick: () -> Unit,
    minHeight: Dp,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding =
            PaddingValues(
                start = NhaSpacing.space2,
                end = NhaSpacing.space4,
                top = NhaSpacing.space2,
                bottom = NhaSpacing.space2,
            ),
        modifier =
            modifier
                .heightIn(min = minHeight)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) NhaTheme.colors.accentPressed else Color.Transparent),
    ) {
        content()
    }
}
