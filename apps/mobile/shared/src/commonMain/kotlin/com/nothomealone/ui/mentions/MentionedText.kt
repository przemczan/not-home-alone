package com.nothomealone.ui.mentions

import androidx.compose.runtime.Composable
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaTheme

/**
 * A stored text with each mention as `@Name` ([nameOf]) on the subtle accent, a mention of [viewerId]
 * filled with the accent and in bold (design-system 0014): how a message and a comment draw their text.
 */
@Composable
fun mentionedText(
    text: String,
    viewerId: String?,
    nameOf: (memberId: String) -> String,
): AnnotatedString {
    val colors = NhaTheme.colors
    val mention = SpanStyle(color = colors.brandSubtleForeground, background = colors.brandSubtle, fontWeight = NhaFontWeight.weightMedium)
    val mentionOfViewer = SpanStyle(color = colors.brandForeground, background = colors.brand, fontWeight = NhaFontWeight.weightSemibold)
    val viewer = viewerId?.lowercase()
    return buildAnnotatedString {
        parseMessageText(text).forEach { segment ->
            when (segment) {
                is MessageSegment.Text -> {
                    append(segment.text)
                }

                is MessageSegment.Mention -> {
                    withStyle(if (segment.memberId == viewer) mentionOfViewer else mention) { append("@" + nameOf(segment.memberId)) }
                }
            }
        }
    }
}
