package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.tooling.preview.Preview
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * An 8 dp Ember dot on Foundation, with a 2 dp ring of the card colour around it so it stands out
 * where it overlaps an icon. It is decorative: whatever it sits on says what it means.
 */
@Composable
fun Dot(modifier: Modifier = Modifier) {
    val ring = NhaTheme.colors.card
    Box(
        modifier =
            modifier
                .size(NhaSpacing.space2)
                .drawBehind { drawCircle(color = ring, radius = size.minDimension / 2 + NhaSpacing.space0Point5.toPx()) }
                .background(NhaTheme.colors.indicator, CircleShape),
    )
}

/** A Dot as on the design's component board. */
@Composable
internal fun DotSamples() {
    Dot()
}

@Preview
@Composable
private fun DotPreview() {
    ComponentPreview { DotSamples() }
}
