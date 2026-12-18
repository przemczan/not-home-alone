package com.nothomealone.ui.theme

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import com.composeunstyled.focusRing

/** The smallest touch target of every control and tappable row (docs/mobile-app/decisions/0014). */
val MinimumTouchTarget: Dp = NhaSpacing.space12

/**
 * Makes the hit area at least [MinimumTouchTarget] square, whatever the drawn size: a smaller drawn
 * control centres itself in it.
 */
fun Modifier.minimumTouchTarget(): Modifier = sizeIn(minWidth = MinimumTouchTarget, minHeight = MinimumTouchTarget)

/** A tap target that shows no ripple, as Unstyled's theme gives none: the item itself says what it opens. */
fun Modifier.tappable(onClick: () -> Unit): Modifier =
    clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick)

/** The Ember focus ring, drawn outside [shape] while a keyboard or switch access has focus on it. */
@Composable
fun Modifier.nhaFocusRing(
    interactionSource: InteractionSource,
    shape: Shape,
): Modifier =
    focusRing(
        interactionSource = interactionSource,
        width = NhaSpacing.space0Point5,
        color = NhaTheme.colors.ring,
        shape = shape,
        offset = NhaSpacing.space0Point5,
    )
