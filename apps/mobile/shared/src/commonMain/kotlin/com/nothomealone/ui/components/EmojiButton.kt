package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.unit.TextUnit
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * One emoji to pick, such as a reaction or a reward's: a 48 dp circle with the emoji in the phone's own font, on
 * `primary` while it is [selected]. Screen readers hear its translated [name] rather than the emoji, and whether it is
 * selected.
 */
@Composable
internal fun EmojiButton(
    emoji: String,
    name: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) = RoundChoice(name, selected, onClick, modifier) { Text(text = emoji, fontSize = emojiSize()) }

/** The choice of no emoji beside the [EmojiButton]s: the [icon] shown in its place. */
@Composable
internal fun NoEmojiButton(
    icon: DrawableResource,
    name: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) = RoundChoice(name, selected, onClick, modifier) {
    Icon(
        icon = icon,
        contentDescription = null,
        tint = if (selected) NhaTheme.colors.primaryForeground else NhaTheme.colors.foreground,
    )
}

@Composable
private fun RoundChoice(
    name: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier,
    content: @Composable () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val background =
        when {
            pressed -> colors.accentPressed
            selected -> colors.primary
            else -> Color.Transparent
        }
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.Center,
        modifier =
            modifier
                .size(MinimumTouchTarget)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(background)
                .clearAndSetSemantics {
                    contentDescription = name
                    role = Role.Button
                    this.selected = selected
                    onClick {
                        onClick()
                        true
                    }
                },
    ) { content() }
}

/** The design's 26 px emoji: 24 sp is the nearest type step. It stops growing while it still fits its round button or tile. */
@Composable
internal fun emojiSize(): TextUnit = with(LocalDensity.current) { minOf(NhaFontSize.text2xl.toDp(), NhaSpacing.space8).toSp() }
