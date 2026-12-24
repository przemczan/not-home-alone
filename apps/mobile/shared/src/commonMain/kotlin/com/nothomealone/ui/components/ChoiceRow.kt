package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.ui.theme.NhaSpacing

/**
 * What to pick for one of several, such as which alerts about a person: the [title] with a [supporting] line after
 * its [lead], and a few [chips] at the row's end. At large text the chips go under the title.
 */
@Composable
fun ChoiceRow(
    title: String,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    lead: (@Composable () -> Unit)? = null,
    chips: @Composable () -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.space14)
                    .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LeadSlot { lead?.invoke() }
            RowWords(title = title, supporting = supporting, value = null)
            if (!largeText) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) { chips() }
            }
        }
        if (largeText) ChipGroup(chips = chips)
    }
}
