package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

private const val COLUMNS_OF_FOUR = 4
private const val COLUMNS_OF_THREE = 3

/** One of the colours to pick from in [ColourTiles], by its [label]; a null [colour] is none. */
class ColourTile(
    val label: String,
    val colour: Color?,
    val selected: Boolean,
    val onPick: () -> Unit,
)

/**
 * Colours to pick one of, in a form or a panel: a tile each with the colour over its name, the picked one outlined and
 * ticked. They make full rows of four or of three, whichever fits their number, and two in a row at large text.
 */
@Composable
fun ColourTiles(
    tiles: List<ColourTile>,
    modifier: Modifier = Modifier,
) {
    val columns =
        when {
            largeText -> COLUMNS_AT_LARGE_TEXT
            tiles.size % COLUMNS_OF_FOUR == 0 -> COLUMNS_OF_FOUR
            else -> COLUMNS_OF_THREE
        }
    TileGrid(tiles, columns, modifier.selectableGroup()) { tile, tileModifier -> Swatch(tile, tileModifier) }
}

@Composable
private fun Swatch(
    tile: ColourTile,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.xl)
    Box(
        modifier =
            modifier
                .fillMaxHeight()
                .heightIn(min = NhaSpacing.optionTileHeight)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) colors.accentPressed else DesignLook.fill)
                .then(if (tile.selected) Modifier.border(NhaSpacing.space0Point5, colors.foreground, shape) else Modifier)
                .selectable(
                    selected = tile.selected,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = tile.onPick,
                ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = NhaSpacing.space1, vertical = NhaSpacing.space2),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        ) {
            Box(
                modifier =
                    Modifier
                        .size(NhaSpacing.space7)
                        .background(tile.colour ?: colors.page, CircleShape)
                        .then(
                            if (tile.colour == null) {
                                Modifier.border(NhaBorderWidth.borderWidth, colors.subtleForeground, CircleShape)
                            } else {
                                Modifier
                            },
                        ),
                contentAlignment = Alignment.Center,
            ) {
                if (tile.selected) {
                    Icon(
                        icon = Res.drawable.ic_check,
                        contentDescription = null,
                        size = NhaSpacing.space4,
                        tint = if (tile.colour == null) colors.foreground else colors.page,
                    )
                }
            }
            Text(text = tile.label, style = NhaTheme.typography.label, color = colors.foreground, textAlign = TextAlign.Center)
        }
    }
}
