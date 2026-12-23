package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * A field of a form in the dock's panel that a tap opens a picker for: the [label], and what is set now as grey pills
 * at the end, such as a day and a time. The whole row is the button. At large text the pills go under the label.
 */
@Composable
fun ValueRow(
    label: String,
    icon: DrawableResource,
    values: List<String>,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    RowBox(
        minHeight = NhaSpacing.space14,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onClick,
        onOptions = null,
        modifier = modifier,
        enabled = enabled,
    ) {
        LeadSlot { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.foreground) }
        if (largeText) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                Row { RowWords(title = label, supporting = null, value = null, wrap = true) }
                Pills(values)
            }
        } else {
            RowWords(title = label, supporting = null, value = null)
            Pills(values)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Pills(values: List<String>) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        values.forEach { value ->
            Box(
                modifier =
                    Modifier
                        .heightIn(min = NhaSpacing.space10)
                        .background(DesignLook.fill, CircleShape)
                        .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space1),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = value,
                    style = DesignLook.status.copy(fontFeatureSettings = "tnum"),
                    fontWeight = NhaFontWeight.weightMedium,
                    color = NhaTheme.colors.foreground,
                )
            }
        }
    }
}
