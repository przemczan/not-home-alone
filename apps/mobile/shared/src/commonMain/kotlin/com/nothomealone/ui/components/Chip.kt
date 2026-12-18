package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.ProvideContentColor
import com.composeunstyled.Text
import com.composeunstyled.UnstyledCheckbox
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.mobile_catalogue_chip_bakery
import com.nothomealone.resources.mobile_catalogue_chip_dairy
import com.nothomealone.resources.mobile_catalogue_chip_fruit
import com.nothomealone.resources.mobile_catalogue_chip_ola
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * A filter chip on Unstyled Checkbox, which hosts the chip's own content: a 40 dp pill with a 14 sp
 * medium [text], centred in a hit area of at least 48 × 48 dp, that toggles [selected]. Selected, it
 * turns the subtle accent colour and loses its border.
 *
 * Before the text it shows [leading] (such as a member's colour or avatar) or else [leadingIcon]; with
 * neither, a selected chip shows a check, as on the design's board. Screen readers hear one node with
 * the Checkbox role, its state, disabled and the text. The pill grows with the font scale. While not
 * [enabled] it fades to the design's disabled opacity.
 *
 * After the text it shows [trailing], such as a [Count] of what the filter holds.
 *
 * A [compact] chip, as a weekday of design 9.8's repeat, shows no check and no side padding: the pill fills
 * the width its [modifier] gives it, such as a share of a row, with the text centred.
 */
@Composable
fun Chip(
    text: String,
    selected: Boolean,
    onSelectedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    leadingIcon: DrawableResource? = null,
    leading: (@Composable () -> Unit)? = null,
    compact: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val content = if (selected) colors.brandSubtleForeground else colors.foreground
    val icon = leadingIcon ?: if (selected && !compact) Res.drawable.ic_check else null
    val fill = if (compact) Modifier.fillMaxWidth() else Modifier

    UnstyledCheckbox(
        checked = selected,
        onCheckedChange = onSelectedChange,
        enabled = enabled,
        interactionSource = interactionSource,
        modifier = if (enabled) modifier else modifier.alpha(DisabledAlpha),
    ) {
        Box(modifier = Modifier.minimumTouchTarget().then(fill), contentAlignment = Alignment.Center) {
            Row(
                modifier =
                    fill
                        .heightIn(min = NhaSpacing.space10)
                        .nhaFocusRing(interactionSource, CircleShape)
                        .background(if (selected) colors.brandSubtle else colors.card, CircleShape)
                        .border(NhaBorderWidth.borderWidth, if (selected) Color.Transparent else colors.borderStrong, CircleShape)
                        .padding(horizontal = if (compact) NhaSpacing.space0 else NhaSpacing.space3Point5, vertical = NhaSpacing.space1),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ProvideContentColor(content) {
                    when {
                        leading != null -> leading()
                        icon != null -> Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4Point5, tint = content)
                    }
                }
                Text(text = text, style = NhaTheme.typography.label, color = content)
                trailing?.invoke()
            }
        }
    }
}

/** Selected and unselected filters, one with a member's colour, and a disabled one. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ChipSamples() {
    var dairy by remember { mutableStateOf(true) }
    var bakery by remember { mutableStateOf(false) }
    var ola by remember { mutableStateOf(false) }
    val pink = NhaTheme.colors.members.pink.color
    FlowRow(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Chip(text = stringResource(Res.string.mobile_catalogue_chip_dairy), selected = dairy, onSelectedChange = { dairy = it })
        Chip(text = stringResource(Res.string.mobile_catalogue_chip_bakery), selected = bakery, onSelectedChange = { bakery = it })
        Chip(
            text = stringResource(Res.string.mobile_catalogue_chip_ola),
            selected = ola,
            onSelectedChange = { ola = it },
            leading = { Box(modifier = Modifier.size(NhaSpacing.space2Point5).background(pink, CircleShape)) },
        )
        Chip(text = stringResource(Res.string.mobile_catalogue_chip_fruit), selected = false, onSelectedChange = {}, enabled = false)
    }
}

@Preview
@Composable
private fun ChipPreview() {
    ComponentPreview { ChipSamples() }
}
