package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * A link to another module's item, as the design system's ItemLink: an icon tile, the item's [title], its
 * module's name and a chevron, the whole card one button as wide as it may grow. [onLongClick] lets a
 * long-press reach what the card sits in, such as a message's actions, which the card's own click handling
 * would otherwise swallow. With [onClick] null it is a preview of what is sent, as in Send to chat: no
 * chevron, nothing to tap.
 */
@Composable
fun ItemLink(
    title: String,
    moduleName: String,
    icon: DrawableResource,
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    onLongClick: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlMd)
                .nhaFocusRing(interactionSource, shape)
                .background(if (pressed) colors.accentPressed else colors.card, shape)
                .border(NhaBorderWidth.borderWidth, if (pressed) colors.borderStrong else colors.border, shape)
                .then(
                    if (onClick == null) {
                        Modifier
                    } else {
                        Modifier.combinedClickable(
                            interactionSource = interactionSource,
                            indication = null,
                            role = Role.Button,
                            onLongClick = onLongClick,
                            onClick = onClick,
                        )
                    },
                ).padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(NhaSpacing.space8).background(colors.muted, RoundedCornerShape(NhaRadius.sm)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4, tint = colors.mutedForeground)
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = NhaTheme.typography.bodySm.copy(fontWeight = NhaFontWeight.weightMedium),
                color = colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = moduleName,
                style = NhaTheme.typography.caption,
                color = colors.subtleForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (onClick != null) {
            Icon(icon = Res.drawable.ic_chevron_right, contentDescription = null, size = NhaSpacing.space4, tint = colors.subtleForeground)
        }
    }
}

/**
 * A link the member can't open, as the design system's ItemLink in its other two states: muted text in a
 * dashed box as wide as its words, saying why ([text]), with its [icon]; no title, nothing to tap.
 */
@Composable
fun ItemLinkNotOpen(
    text: String,
    icon: DrawableResource,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val dashed = colors.borderStrong
    Row(
        modifier =
            modifier
                .heightIn(min = NhaSpacing.controlMd)
                .drawBehind {
                    val dash = DashLength.toPx()
                    drawRoundRect(
                        color = dashed,
                        style =
                            Stroke(
                                width = NhaBorderWidth.borderWidth.toPx(),
                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash)),
                            ),
                        cornerRadius = CornerRadius(NhaRadius.lg.toPx()),
                    )
                }.padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4, tint = colors.subtleForeground)
        Text(text = text, style = NhaTheme.typography.bodySm, color = colors.subtleForeground)
    }
}

/** The dashes of a link that can't be opened, as the web's dashed border. */
private val DashLength = 4.dp
