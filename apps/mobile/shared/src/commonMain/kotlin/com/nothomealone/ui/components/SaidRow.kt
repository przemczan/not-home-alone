package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * What someone wrote, such as a comment: their avatar, [name] and [time], then the [text], whole however long. One
 * that [continues] what the same person wrote just before leaves out who and when. A tap opens its options
 * ([onClick]).
 */
@Composable
fun SaidRow(
    name: String,
    color: NhaMemberColor,
    time: String,
    text: AnnotatedString,
    modifier: Modifier = Modifier,
    photoUrl: String? = null,
    continues: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    RowBox(
        minHeight = NhaSpacing.controlLg,
        shape = RoundedCornerShape(NhaRadius.lg),
        onClick = onClick,
        onOptions = null,
        modifier = modifier,
        verticalAlignment = Alignment.Top,
    ) {
        LeadSlot {
            if (!continues) {
                // The name follows; the avatar adds nothing for a screen reader.
                Avatar(name = name, color = color, photoUrl = photoUrl, modifier = Modifier.clearAndSetSemantics {})
            }
        }
        Column(modifier = Modifier.weight(1f)) {
            if (!continues) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    Text(
                        text = name,
                        style = DesignLook.rowTitle,
                        color = colors.foreground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false).alignByBaseline(),
                    )
                    Text(
                        text = time,
                        style = NhaTheme.typography.bodySm,
                        color = colors.mutedForeground,
                        maxLines = 1,
                        modifier = Modifier.alignByBaseline(),
                    )
                }
            }
            Text(text = text, style = NhaTheme.typography.body, color = colors.foreground)
        }
    }
}
