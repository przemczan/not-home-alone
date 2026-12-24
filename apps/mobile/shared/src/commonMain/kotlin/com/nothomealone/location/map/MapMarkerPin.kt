package com.nothomealone.location.map

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_avatar_stack_overflow
import com.nothomealone.ui.components.atAnyFontScale
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * A member's spot on the map, the same in every renderer: a dot of their colour with a white edge, which reads
 * over any basemap, and their initials, with their name on a label under it (docs/location/design/redesign.html, "The
 * map"). The member whose card is open is larger and ringed in their colour; a stale position is faded; while "locate
 * now" asks the member's phone a ring of their colour pulses out of the dot (design 1.3). Only drawn: the renderer
 * centres it on the spot and makes it tappable, so the dot stays in its middle, with as much room above it as the
 * label takes below. Screen readers say its [label][MapMarker.label], never the initials. Google Maps draws a marker once as a picture, so there the ring stands still.
 */
@Composable
fun MapMarkerPin(
    marker: MapMarker,
    modifier: Modifier = Modifier,
) {
    Layout(
        modifier =
            modifier
                .alpha(if (marker.stale) STALE_ALPHA else 1f)
                .clearAndSetSemantics { contentDescription = marker.label },
        content = {
            if (marker.others.isEmpty()) MarkerDot(marker) else MarkerFaces(marker)
            if (marker.name.isNotEmpty()) MarkerLabel(marker.name)
        },
    ) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val dot = measurables[0].measure(loose)
        val label = measurables.getOrNull(1)?.measure(loose)
        val gap = NhaSpacing.space1.roundToPx()
        val below = label?.let { gap + it.height } ?: 0
        val width = maxOf(dot.width, label?.width ?: 0)
        layout(width, dot.height + 2 * below) {
            dot.place((width - dot.width) / 2, below)
            label?.place((width - label.width) / 2, below + dot.height + gap)
        }
    }
}

/** The dots of everyone on a shared [marker], overlapping: at most [MAX_FACES] circles, the last then counting the rest. */
@Composable
private fun MarkerFaces(marker: MapMarker) {
    val faces = listOf(MapFace(marker.initials, marker.colour)) + marker.others
    val shown = if (faces.size > MAX_FACES) faces.take(MAX_FACES - 1) else faces
    val hidden = faces.size - shown.size
    Row(horizontalArrangement = Arrangement.spacedBy(-NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
        shown.forEach { MarkerDot(marker.copy(initials = it.initials, colour = it.colour)) }
        if (hidden > 0) MarkerCount(stringResource(Res.string.mobile_components_avatar_stack_overflow, hidden.toString()))
    }
}

/** "+2" after the faces of a shared marker. */
@Composable
private fun MarkerCount(text: String) {
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space8)
                .background(NhaTheme.colors.card, CircleShape)
                .border(NhaSpacing.space0Point5, Color.White, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = NhaTheme.typography.label,
            fontSize =
                NhaTheme.typography.label.fontSize
                    .atAnyFontScale(),
            color = NhaTheme.colors.foreground,
            singleLine = true,
        )
    }
}

/** The dot of [marker]'s colour with their initials, ringed while selected and pulsing while located. */
@Composable
private fun MarkerDot(marker: MapMarker) {
    val ring =
        if (marker.selected) {
            Modifier
                .border(NhaSpacing.space1, marker.colour.copy(alpha = SELECTED_RING_ALPHA), CircleShape)
                .padding(NhaSpacing.space1)
        } else {
            Modifier
        }
    val pulse = if (marker.locating) pulse(marker.colour) else Modifier
    Box(
        modifier =
            Modifier
                .then(pulse)
                .then(ring)
                .size(if (marker.selected) NhaSpacing.space10 else NhaSpacing.space8)
                .background(marker.colour, CircleShape)
                .border(NhaSpacing.space0Point5, Color.White, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = marker.initials,
            style = NhaTheme.typography.label,
            fontSize = NhaFontSize.textSm.atAnyFontScale(),
            fontWeight = NhaFontWeight.weightSemibold,
            color = Color.White,
            textAlign = TextAlign.Center,
            singleLine = true,
        )
    }
}

/** The design's `.mk .lbl`: the member's name on a card-coloured pill with a shadow, which reads over any basemap. */
@Composable
private fun MarkerLabel(name: String) {
    val colors = NhaTheme.colors
    Box(
        modifier =
            Modifier
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .heightIn(min = NhaSpacing.space7)
                .background(colors.card, CircleShape)
                .padding(horizontal = NhaSpacing.space2Point5),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = name,
            style = NhaTheme.typography.label,
            fontWeight = NhaFontWeight.weightMedium,
            color = colors.foreground,
            singleLine = true,
        )
    }
}

/**
 * The member's own dot (location-fixes design 1.5), the same in every renderer: a dot of [MapYou.colour] in a white
 * ring with a hairline and a shadow, which reads over any basemap, and no initials. Only drawn: the renderer places it,
 * draws its accuracy ring and makes it tappable.
 */
@Composable
fun MapYouDot(
    you: MapYou,
    modifier: Modifier = Modifier,
) {
    val shape = CircleShape
    Box(
        modifier =
            modifier
                .semantics { contentDescription = you.label }
                // 22 dp, the design's dot; no spacing token is 22.
                .size(22.dp)
                .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .border(NhaSpacing.spacePx, you.colour.copy(alpha = YOU_OUTLINE_ALPHA), shape)
                .padding(NhaSpacing.spacePx)
                .background(Color.White, shape)
                .padding(YOU_RING)
                .background(you.colour, shape),
    )
}

/**
 * A ring of [colour] growing out of the dot and fading, again and again, drawn past the pin's own bounds. With reduced
 * motion it stands still halfway.
 */
@Composable
private fun pulse(colour: Color): Modifier {
    if (NhaTheme.reducedMotion) return Modifier.pulseRing(colour) { STILL_PULSE }
    val transition = rememberInfiniteTransition(label = "locating")
    val progress by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(PULSE_MILLIS), RepeatMode.Restart),
        label = "locating pulse",
    )
    return Modifier.pulseRing(colour) { progress }
}

private fun Modifier.pulseRing(
    colour: Color,
    progress: () -> Float,
): Modifier =
    drawBehind {
        drawCircle(
            color = colour.copy(alpha = PULSE_ALPHA * (1f - progress())),
            radius = size.minDimension / 2 * (1f + PULSE_GROWTH * progress()),
        )
    }

/** A stale position shows, but plainly isn't where the member is now (design 2, "Last seen"). */
private const val STALE_ALPHA = 0.5f

private const val SELECTED_RING_ALPHA = 0.35f

/** A shared marker shows this many circles at most. */
private const val MAX_FACES = 3

/** The white ring around the member's own dot, 3 dp as the design draws it, less the hairline outside it. */
private val YOU_RING = NhaSpacing.space0Point5
private const val YOU_OUTLINE_ALPHA = 0.6f

private const val PULSE_MILLIS = 1_400
private const val PULSE_ALPHA = 0.45f
private const val STILL_PULSE = 0.5f

/** How far past the dot the ring grows, as a share of its radius. */
private const val PULSE_GROWTH = 1.2f
