package com.nothomealone.ui.components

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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.ProvideContentColor
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_catalogue_list_row_auto
import com.nothomealone.resources.mobile_catalogue_list_row_last_synced
import com.nothomealone.resources.mobile_catalogue_list_row_selected
import com.nothomealone.resources.mobile_catalogue_list_row_selected_supporting
import com.nothomealone.resources.mobile_catalogue_list_row_theme
import com.nothomealone.resources.mobile_catalogue_list_row_time
import com.nothomealone.resources.mobile_catalogue_list_row_to_buy
import com.nothomealone.resources.mobile_catalogue_list_row_weekly_shop
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A row of a list, the width of its parent: an optional [leading] icon or avatar, the [title] with
 * optional [supportingText] below it, and under that any [supporting] content of the caller's own, such as
 * a line with a [Badge]; an optional [meta] such as a time, and an optional [trailing] control or
 * [ListRowChevron]. At least 56 dp high, 72 dp with both a leading slot and supporting
 * text, and taller when the text grows. Screen readers hear the row as one item. With [onClick] it is
 * a button on Unstyled Button that shades while pressed; [selected] marks the current choice.
 */
@Composable
fun ListRow(
    title: String,
    modifier: Modifier = Modifier,
    supportingText: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    meta: String? = null,
    selected: Boolean = false,
    supporting: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val minHeight = if (leading != null && supportingText != null) NhaSpacing.space18 else NhaSpacing.space14
    val background = if (selected) colors.rowSelected else Color.Transparent
    val rowModifier =
        modifier
            .fillMaxWidth()
            .heightIn(min = minHeight)
            .semantics { if (selected) this.selected = true }

    if (onClick == null) {
        ListRowContent(
            title = title,
            supportingText = supportingText,
            supporting = supporting,
            leading = leading,
            trailing = trailing,
            meta = meta,
            modifier =
                rowModifier
                    .semantics(mergeDescendants = true) {}
                    .background(background)
                    .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        )
        return
    }

    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        modifier =
            rowModifier
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else background),
    ) {
        ListRowContent(title, supportingText, supporting, leading, trailing, meta, Modifier.fillMaxWidth())
    }
}

@Composable
private fun ListRowContent(
    title: String,
    supportingText: String?,
    supporting: (@Composable () -> Unit)?,
    leading: (@Composable () -> Unit)?,
    trailing: (@Composable () -> Unit)?,
    meta: String?,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) {
            ProvideContentColor(colors.mutedForeground) { leading() }
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = typography.body, color = colors.foreground)
            if (supportingText != null) {
                Text(text = supportingText, style = typography.bodySm, color = colors.mutedForeground)
            }
            supporting?.invoke()
        }
        if (meta != null) {
            Text(text = meta, style = typography.mono, color = colors.subtleForeground)
        }
        if (trailing != null) {
            ProvideContentColor(colors.mutedForeground) { trailing() }
        }
    }
}

/** The chevron at the end of a [ListRow] that opens another screen, in the subtle text colour. */
@Composable
fun ListRowChevron(modifier: Modifier = Modifier) {
    Icon(
        icon = Res.drawable.ic_chevron_right,
        contentDescription = null,
        modifier = modifier,
        size = NhaSpacing.space5,
        tint = NhaTheme.colors.subtleForeground,
    )
}

/** Rows as on the design's component board, plus a row with a time and a selected row, in a card. */
@Composable
internal fun ListRowSamples() {
    Card {
        ListRow(
            title = stringResource(Res.string.mobile_catalogue_list_row_weekly_shop),
            supportingText = stringResource(Res.string.mobile_catalogue_list_row_to_buy),
            leading = { Icon(icon = Res.drawable.ic_shopping_cart, contentDescription = null) },
            trailing = { ListRowChevron() },
            onClick = {},
        )
        ListRow(
            title = stringResource(Res.string.mobile_catalogue_list_row_theme),
            leading = { Icon(icon = Res.drawable.ic_moon, contentDescription = null) },
            trailing = {
                Text(text = stringResource(Res.string.mobile_catalogue_list_row_auto), style = NhaTheme.typography.bodySm)
            },
            onClick = {},
        )
        ListRow(
            title = stringResource(Res.string.mobile_catalogue_list_row_last_synced),
            meta = stringResource(Res.string.mobile_catalogue_list_row_time),
        )
        ListRow(
            title = stringResource(Res.string.mobile_catalogue_list_row_selected),
            supportingText = stringResource(Res.string.mobile_catalogue_list_row_selected_supporting),
            selected = true,
            onClick = {},
        )
    }
}

@Preview
@Composable
private fun ListRowPreview() {
    ComponentPreview { ListRowSamples() }
}
