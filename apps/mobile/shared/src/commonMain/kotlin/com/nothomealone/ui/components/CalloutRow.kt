package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * What to know before anything else in a panel, on a grey box, such as why a Parent sent a task back: the [title] over
 * its [text], both whole however long. The [lead] is a picture of what the title says, such as that Parent's avatar, so
 * screen readers skip it. One that leads to what to do about it ([onClick]) has an arrow at its end.
 */
@Composable
fun CalloutRow(
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    lead: @Composable () -> Unit,
) {
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val tap =
        if (onClick == null) {
            Modifier.semantics(mergeDescendants = true) {}
        } else {
            Modifier
                .nhaFocusRing(interactionSource, shape)
                .clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick)
        }
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2)
                .then(tap)
                .background(if (pressed) NhaTheme.colors.accentPressed else DesignLook.fill, shape)
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space3Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(modifier = Modifier.clearAndSetSemantics {}) { LeadSlot(lead) }
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = DesignLook.rowTitle, color = NhaTheme.colors.foreground)
            Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
        }
        if (onClick != null) {
            Icon(
                icon = Res.drawable.ic_chevron_right,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.subtleForeground,
            )
        }
    }
}

/** A [CalloutRow] about something that needs doing, such as a second step to add: a tap goes straight to the fix. */
@Composable
fun WarningRow(
    title: String,
    text: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) = CalloutRow(title = title, text = text, modifier = modifier, onClick = onClick) {
    Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.warningForeground)
}
