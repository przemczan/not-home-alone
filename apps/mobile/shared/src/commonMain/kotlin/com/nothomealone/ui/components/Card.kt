package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_card_body
import com.nothomealone.resources.mobile_catalogue_card_raised
import com.nothomealone.resources.mobile_catalogue_card_see_all
import com.nothomealone.resources.mobile_catalogue_card_tappable
import com.nothomealone.resources.mobile_catalogue_card_title
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A surface that groups content, on Foundation: the card colour, a 1 dp border and large rounded
 * corners that clip what is inside. It has no padding of its own, so rows reach its edges; pad the
 * content that needs it. [raised] adds a shadow. With [onClick] the whole card is one button that
 * shades while pressed, on Unstyled Button, and at least the 48 × 48 dp touch target. With [onLongClick]
 * too, a long-press does that instead, on Foundation's combined clickable, which screen readers offer as
 * the card's long-press action named [onLongClickLabel]. A [tint], such as a note's colour, replaces the
 * card colour and drops the border.
 */
@Composable
fun Card(
    modifier: Modifier = Modifier,
    raised: Boolean = false,
    onClick: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    onLongClickLabel: String? = null,
    tint: Color? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val shadows = if (raised) NhaTheme.shadows.sm else emptyList()
    val background = tint ?: colors.card
    val border = if (tint == null) colors.border else Color.Transparent
    val surface =
        modifier
            .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })

    if (onClick == null) {
        Column(
            modifier =
                surface
                    .clip(shape)
                    .background(background)
                    .border(NhaBorderWidth.borderWidth, border, shape),
            content = content,
        )
        return
    }

    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val pressable =
        surface
            .minimumTouchTarget()
            .nhaFocusRing(interactionSource, shape)
            .clip(shape)
            .background(if (pressed) colors.accentPressed else background)
            .border(NhaBorderWidth.borderWidth, border, shape)
    if (onLongClick == null) {
        UnstyledButton(
            onClick = onClick,
            role = Role.Button,
            interactionSource = interactionSource,
            contentAlignment = Alignment.TopStart,
            modifier = pressable,
        ) {
            Column(content = content)
        }
        return
    }
    Column(
        modifier =
            pressable.combinedClickable(
                interactionSource = interactionSource,
                indication = null,
                role = Role.Button,
                onLongClickLabel = onLongClickLabel,
                onLongClick = onLongClick,
                onClick = onClick,
            ),
        content = content,
    )
}

/**
 * The title row at the top of a [Card], as the design's card header: a card title that screen
 * readers treat as a heading, and an optional [action] at its end, such as a ghost Button.
 */
@Composable
fun CardHeader(
    title: String,
    modifier: Modifier = Modifier,
    action: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space3Point5,
                    bottom = NhaSpacing.space1Point5,
                ),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = NhaTheme.typography.cardTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        action?.invoke()
    }
}

/** A card with a header, a raised card, and a card you can tap. */
@Composable
internal fun CardSamples() {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Card(modifier = Modifier.fillMaxWidth()) {
            CardHeader(
                title = stringResource(Res.string.mobile_catalogue_card_title),
                action = {
                    Button(text = stringResource(Res.string.mobile_catalogue_card_see_all), onClick = {}, variant = ButtonVariant.Ghost)
                },
            )
            CardBodySample(stringResource(Res.string.mobile_catalogue_card_body))
        }
        Card(modifier = Modifier.fillMaxWidth(), raised = true) {
            CardBodySample(stringResource(Res.string.mobile_catalogue_card_raised))
        }
        Card(modifier = Modifier.fillMaxWidth(), onClick = {}) {
            CardBodySample(stringResource(Res.string.mobile_catalogue_card_tappable))
        }
    }
}

@Composable
private fun CardBodySample(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.padding(NhaSpacing.space4),
    )
}

@Preview
@Composable
private fun CardPreview() {
    ComponentPreview { CardSamples() }
}
