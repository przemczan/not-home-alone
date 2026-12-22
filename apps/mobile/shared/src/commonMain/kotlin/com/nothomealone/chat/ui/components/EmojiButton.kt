package com.nothomealone.chat.ui.components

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
import org.jetbrains.compose.resources.stringResource

/**
 * One emoji to react with, as the quick reactions and the picker show it: a 48 dp circle with the emoji
 * in the phone's own font, on the subtle accent while the viewer gave it ([selected]). Screen readers
 * hear the emoji's translated name rather than the emoji, and whether it is selected.
 */
@Composable
internal fun EmojiButton(
    emoji: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val name = reactionOf(emoji)?.let { stringResource(it.name) } ?: emoji
    val background =
        when {
            pressed -> colors.accentPressed
            selected -> colors.brandSubtle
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
    ) {
        Text(text = emoji, fontSize = emojiSize())
    }
}

/** The design's 26 px emoji: 24 sp is the nearest type step. It stops growing while it still fits its round button. */
@Composable
private fun emojiSize(): TextUnit = with(LocalDensity.current) { minOf(NhaFontSize.text2xl.toDp(), NhaSpacing.space8).toSp() }
