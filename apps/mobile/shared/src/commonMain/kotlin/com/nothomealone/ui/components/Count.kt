package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_count_over_max
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * A small Ember pill with a number, such as unread messages, on Foundation: at least 20 dp, a 14 sp
 * semibold tabular number, and "[max]+" above [max]. Screen readers read the whole [count]. How many there are of
 * what isn't new ([isNew] false) is in the quiet ink rather than Ember, which only means new.
 */
@Composable
fun Count(
    count: Int,
    modifier: Modifier = Modifier,
    max: Int = 99,
    isNew: Boolean = true,
) {
    val shown = if (count > max) stringResource(Res.string.mobile_components_count_over_max, max.toString()) else count.toString()
    Box(
        modifier =
            modifier
                .clearAndSetSemantics { contentDescription = count.toString() }
                .sizeIn(minWidth = NhaSpacing.space5, minHeight = NhaSpacing.space5)
                .background(if (isNew) NhaTheme.colors.brand else NhaTheme.colors.primary, CircleShape)
                .padding(horizontal = NhaSpacing.space1Point5),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = shown,
            style = NhaTheme.typography.label.copy(fontFeatureSettings = "tnum"),
            fontWeight = NhaFontWeight.weightSemibold,
            color = if (isNew) NhaTheme.colors.brandForeground else NhaTheme.colors.primaryForeground,
            textAlign = TextAlign.Center,
        )
    }
}

/** Counts of one, of several digits, and over the maximum. */
@Composable
internal fun CountSamples() {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
        Count(count = 3)
        Count(count = 42)
        Count(count = 120)
        Count(count = 2, isNew = false)
    }
}

@Preview
@Composable
private fun CountPreview() {
    ComponentPreview { CountSamples() }
}
