package com.nothomealone.ui.components

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import com.composeunstyled.UnstyledSwitch
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/** An [OptionRow] that turns something on and off: the whole row is the switch. */
@Composable
fun OptionSwitchRow(
    text: String,
    icon: DrawableResource,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    enabled: Boolean = true,
) = OptionSwitchRow(
    text = text,
    checked = checked,
    onCheckedChange = onCheckedChange,
    lead = { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) },
    modifier = modifier,
    supporting = supporting,
    enabled = enabled,
)

/**
 * An [OptionSwitchRow] about someone or something with its own [lead], such as a member's avatar; the [text] names it.
 * One [blocked] by another is dimmed and says so in [supporting], and a tap still answers, with what to do first.
 */
@Composable
fun OptionSwitchRow(
    text: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    lead: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    enabled: Boolean = true,
    minHeight: Dp = NhaSpacing.space13,
    blocked: Boolean = false,
) {
    val interactionSource = remember { MutableInteractionSource() }
    UnstyledSwitch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        enabled = enabled,
        interactionSource = interactionSource,
        modifier = modifier.fillMaxWidth().then(if (enabled && !blocked) Modifier else Modifier.alpha(DisabledAlpha)),
    ) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = minHeight)
                    .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LeadSlot { Box(modifier = Modifier.clearAndSetSemantics {}) { lead() } }
            RowWords(title = text, supporting = supporting, value = null, wrap = true)
            SwitchTrack(interactionSource)
        }
    }
}
