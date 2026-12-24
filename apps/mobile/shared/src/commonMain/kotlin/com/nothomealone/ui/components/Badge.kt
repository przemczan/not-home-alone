package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_badge_new
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** A word at a row's end that marks it as new, in the tint of the brand colour. */
@Composable
fun Badge(
    text: String,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    Text(
        text = text,
        style = NhaTheme.typography.label,
        color = colors.brandSubtleForeground,
        modifier =
            modifier
                .background(colors.brandSubtle, CircleShape)
                .padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space0Point5),
    )
}

@Composable
internal fun BadgeSamples() {
    Badge(text = stringResource(Res.string.mobile_catalogue_badge_new))
}

@Preview
@Composable
private fun BadgePreview() {
    ComponentPreview { BadgeSamples() }
}
