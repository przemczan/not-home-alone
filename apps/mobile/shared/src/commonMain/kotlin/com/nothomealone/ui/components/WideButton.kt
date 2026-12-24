package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * A grey button as wide as its place, for an act that needs words and isn't the screen's main one: a choice above the
 * dock's row, or what a message offers. In a row with options of its own, holding it opens them ([onHold], named by
 * [holdLabel]).
 */
@Composable
fun WideButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: DrawableResource? = null,
    enabled: Boolean = true,
    onHold: (() -> Unit)? = null,
    holdLabel: String? = null,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val content = if (enabled) colors.foreground else colors.mutedForeground
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlLg)
                .nhaFocusRing(interactionSource, ControlShape)
                .clip(ControlShape)
                .background(if (pressed) colors.accentPressed else DesignLook.fill)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    enabled = enabled,
                    role = Role.Button,
                    onLongClickLabel = holdLabel,
                    onLongClick = onHold,
                    onClick = onClick,
                ).padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = content)
        Text(
            text = text,
            style = DesignLook.rowTitle,
            fontWeight = NhaFontWeight.weightSemibold,
            color = content,
            textAlign = TextAlign.Center,
        )
    }
}
