package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_catalogue_empty_state_new_list
import com.nothomealone.resources.mobile_catalogue_empty_state_text
import com.nothomealone.resources.mobile_catalogue_empty_state_title
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * What a list shows while it has nothing, on Foundation (docs/mobile-app/decisions/0017): the [icon]
 * in a 72 dp round tile, the [title], which screen readers treat as a heading, one [text] line of what
 * goes here, and the one [action] that fills it, such as a Button. Centred, with the design's room
 * around it. A [positive] one, a list cleared rather than new such as "All done", tints the tile green
 * (design 11.6).
 */
@Composable
fun EmptyState(
    icon: DrawableResource,
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    positive: Boolean = false,
    action: (@Composable () -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    Column(
        modifier =
            modifier.padding(
                start = NhaSpacing.space8,
                end = NhaSpacing.space8,
                top = NhaSpacing.space14,
                bottom = NhaSpacing.space6,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Box(
            modifier =
                Modifier
                    .padding(bottom = NhaSpacing.space1)
                    .size(NhaSpacing.space18)
                    .background(if (positive) colors.successSubtle else colors.card, CircleShape)
                    .border(NhaBorderWidth.borderWidth, if (positive) colors.successBorder else colors.border, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            val tint = if (positive) colors.success else colors.mutedForeground
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space8, tint = tint)
        }
        Text(
            text = title,
            style = NhaTheme.typography.sectionTitle,
            color = colors.foreground,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = text, style = NhaTheme.typography.body, color = colors.mutedForeground, textAlign = TextAlign.Center)
        if (action != null) {
            Box(modifier = Modifier.padding(top = NhaSpacing.space2)) { action() }
        }
    }
}

/** The shopping lists' empty state, as on the design. */
@Composable
internal fun EmptyStateSamples() {
    EmptyState(
        icon = Res.drawable.ic_shopping_cart,
        title = stringResource(Res.string.mobile_catalogue_empty_state_title),
        text = stringResource(Res.string.mobile_catalogue_empty_state_text),
        modifier = Modifier.fillMaxWidth(),
        action = {
            Button(
                text = stringResource(Res.string.mobile_catalogue_empty_state_new_list),
                onClick = {},
                leadingIcon = Res.drawable.ic_plus,
            )
        },
    )
}

@Preview
@Composable
private fun EmptyStatePreview() {
    ComponentPreview { EmptyStateSamples() }
}
