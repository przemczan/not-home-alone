package com.nothomealone.chat.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * "Ola is typing…" above the composer (`.typing`), after three bouncing dots, which stay still under
 * reduced motion. It is a polite live region, so a screen reader hears it as it changes; nothing shows
 * while nobody types.
 */
@Composable
internal fun TypingLine(
    names: List<String>,
    modifier: Modifier = Modifier,
) {
    val text = typingText(names) ?: return
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }
                .padding(start = NhaSpacing.space13, end = NhaSpacing.space3, top = NhaSpacing.space1, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TypingDots()
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}

@Composable
private fun TypingDots() {
    val reducedMotion = NhaTheme.reducedMotion
    val transition = rememberInfiniteTransition()
    val bounce = with(LocalDensity.current) { NhaSpacing.space1.toPx() }
    Row(modifier = Modifier.clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(DOT_GAP)) {
        repeat(DOTS) { index ->
            val lift =
                if (reducedMotion) {
                    null
                } else {
                    transition.animateFloat(
                        initialValue = 0f,
                        targetValue = 1f,
                        animationSpec =
                            infiniteRepeatable(
                                tween(BOUNCE_MILLIS / 2),
                                RepeatMode.Reverse,
                                StartOffset(index * DOT_DELAY_MILLIS),
                            ),
                    )
                }
            Box(
                modifier =
                    Modifier
                        // Read while drawing, so the dots move each frame without recomposing.
                        .graphicsLayer { translationY = -(lift?.value ?: 0f) * bounce }
                        .size(DOT_SIZE)
                        .background(NhaTheme.colors.subtleForeground, CircleShape),
            )
        }
    }
}

private const val DOTS = 3
private const val BOUNCE_MILLIS = 1200
private const val DOT_DELAY_MILLIS = 150
private val DOT_SIZE = NhaSpacing.space1Point5
private val DOT_GAP = NhaSpacing.spacePx * 3
