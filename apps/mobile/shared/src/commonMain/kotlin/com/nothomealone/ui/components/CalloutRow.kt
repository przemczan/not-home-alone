package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * What to know before anything else in a panel, on a grey box, such as why a Parent sent a task back: the [title] over
 * its [text], both whole however long. The [lead] is a picture of what the title says, such as that Parent's avatar, so
 * screen readers skip it.
 */
@Composable
fun CalloutRow(
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    lead: @Composable () -> Unit,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2)
                .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space3Point5)
                .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(modifier = Modifier.clearAndSetSemantics {}) { LeadSlot(lead) }
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = DesignLook.rowTitle, color = NhaTheme.colors.foreground)
            Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
        }
    }
}
