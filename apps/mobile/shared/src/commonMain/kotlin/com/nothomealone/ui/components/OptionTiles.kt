package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** The most tiles in one row; with more they make rows of three. */
private const val MAX_IN_ONE_ROW = 4
private const val COLUMNS_OF_TWO_ROWS = 3
internal const val COLUMNS_AT_LARGE_TEXT = 2

/** One of the most used options, in [OptionTiles]. */
class OptionTile(
    val label: String,
    val icon: DrawableResource,
    /** Whether it is on, for a tile that turns something on or picks a view; null for one that only acts. */
    val selected: Boolean? = null,
    /** What is new there; none for 0. */
    val count: Int = 0,
    val onClick: () -> Unit,
)

/**
 * The most used options at the top of the dock's panel (docs/mobile-app/ui-guidelines.md, section 4): up to four
 * tiles in a row, or six in two rows of three. At large text there are two in a row, so their words fit.
 */
@Composable
fun OptionTiles(
    tiles: List<OptionTile>,
    modifier: Modifier = Modifier,
) {
    val columns =
        when {
            largeText -> COLUMNS_AT_LARGE_TEXT
            tiles.size > MAX_IN_ONE_ROW -> COLUMNS_OF_TWO_ROWS
            else -> tiles.size
        }.coerceAtLeast(1)
    val height = if (columns < MAX_IN_ONE_ROW) NhaSpacing.optionTileHeightTall else NhaSpacing.optionTileHeight
    TileGrid(tiles, columns, modifier) { tile, tileModifier -> Tile(tile, height, tileModifier) }
}

/** [tiles] in rows of [columns], each as wide as the others and as tall as the tallest of its row. */
@Composable
internal fun <T> TileGrid(
    tiles: List<T>,
    columns: Int,
    modifier: Modifier = Modifier,
    tile: @Composable (T, Modifier) -> Unit,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space1, bottom = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        tiles.chunked(columns).forEach { row ->
            Row(
                modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                row.forEach { tile(it, Modifier.weight(1f)) }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun Tile(
    tile: OptionTile,
    height: Dp,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.xl)
    val on = tile.selected == true
    val content = if (on) colors.primaryForeground else colors.foreground
    val background =
        when {
            on -> colors.primary
            pressed -> colors.accentPressed
            else -> DesignLook.fill
        }
    UnstyledButton(
        onClick = tile.onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            modifier
                .fillMaxHeight()
                .heightIn(min = height)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(background)
                .semantics { if (tile.selected != null) selected = on },
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(
                modifier = Modifier.padding(horizontal = NhaSpacing.space1, vertical = NhaSpacing.space2),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
            ) {
                Icon(icon = tile.icon, contentDescription = null, tint = content)
                Text(text = tile.label, style = NhaTheme.typography.label, color = content, textAlign = TextAlign.Center)
            }
            if (tile.count > 0) Count(tile.count, Modifier.align(Alignment.TopEnd).padding(NhaSpacing.space1Point5))
        }
    }
}
