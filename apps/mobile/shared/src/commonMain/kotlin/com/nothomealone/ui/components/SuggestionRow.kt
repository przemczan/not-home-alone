package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_leave_out
import com.nothomealone.resources.common_just_say_it_put_back
import com.nothomealone.resources.common_just_say_it_put_back_named
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** How much of a suggestion shows once it is left out: its words can still be read. */
private const val LEFT_OUT_ALPHA = 0.6f

/**
 * Something suggested to add, for the member to check in a dock's panel: its [kind] over its [title] and what more is known
 * of it ([supporting]), all whole however long. A [question] is what must be chosen first, a [failure] why it couldn't be
 * added. A tap changes it ([onClick]); the cross leaves it out, and it stays, struck through, to be put back ([onLeaveOut]
 * with whether it is [leftOut] from now on). While not [enabled], as when it is being added, nothing of it can be tapped.
 */
@Composable
fun SuggestionRow(
    kind: String,
    title: String,
    icon: DrawableResource,
    leftOut: Boolean,
    onLeaveOut: (leftOut: Boolean) -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    question: String? = null,
    failure: String? = null,
    enabled: Boolean = true,
) {
    val colors = NhaTheme.colors
    val shown = if (leftOut) Modifier.alpha(LEFT_OUT_ALPHA) else Modifier
    RowBox(
        minHeight = NhaSpacing.space16,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onClick.takeIf { enabled && !leftOut },
        onOptions = null,
        modifier = modifier,
        verticalAlignment = Alignment.Top,
    ) {
        LeadSlot { LeadTile(icon, shown) }
        Column(modifier = Modifier.weight(1f).then(shown)) {
            SuggestionLine(kind, colors.mutedForeground)
            Text(
                text = title,
                style = DesignLook.rowTitle.copy(textDecoration = if (leftOut) TextDecoration.LineThrough else null),
                fontWeight = NhaFontWeight.weightMedium,
                color = colors.foreground,
            )
            if (supporting != null) SuggestionLine(supporting, colors.mutedForeground)
            if (!leftOut && question != null) SuggestionLine(question, colors.warningForeground)
            if (!leftOut && failure != null) {
                SuggestionLine(failure, colors.destructiveText, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
        }
        if (leftOut) {
            PutBackButton(title, onClick = { onLeaveOut(false) }, enabled = enabled)
        } else {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.common_just_say_it_leave_out, title),
                onClick = { onLeaveOut(true) },
                enabled = enabled,
            )
        }
    }
}

@Composable
private fun SuggestionLine(
    text: String,
    color: Color,
    modifier: Modifier = Modifier,
) = Text(text = text, style = NhaTheme.typography.bodySm, color = color, modifier = modifier)

@Composable
private fun PutBackButton(
    title: String,
    onClick: () -> Unit,
    enabled: Boolean,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.lg)
    val spoken = stringResource(Res.string.common_just_say_it_put_back_named, title)
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space2),
        modifier =
            Modifier
                .heightIn(min = MinimumTouchTarget)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) NhaTheme.colors.accentPressed else Color.Transparent)
                .semantics { contentDescription = spoken },
    ) {
        Text(
            text = stringResource(Res.string.common_just_say_it_put_back),
            style = NhaTheme.typography.bodySm,
            fontWeight = NhaFontWeight.weightSemibold,
            color = NhaTheme.colors.foreground,
        )
    }
}
