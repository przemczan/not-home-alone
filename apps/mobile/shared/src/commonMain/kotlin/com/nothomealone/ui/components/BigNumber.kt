package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/** The one number a screen is about, such as a Child's points, over its list: the [value], then its [unit], read as one. */
@Composable
fun BigNumber(
    value: String,
    unit: String,
    modifier: Modifier = Modifier,
) {
    FlowRow(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = DesignLook.sidePadding, top = NhaSpacing.space2, end = DesignLook.sidePadding, bottom = NhaSpacing.space1)
                .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Text(
            text = value,
            style = NhaTheme.typography.pageTitle.copy(fontSize = NhaFontSize.text4xl, lineHeight = NhaFontSize.text4xl),
            color = NhaTheme.colors.foreground,
            modifier = Modifier.alignByBaseline(),
        )
        Text(
            text = unit,
            style = DesignLook.rowTitle,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.alignByBaseline(),
        )
    }
}
