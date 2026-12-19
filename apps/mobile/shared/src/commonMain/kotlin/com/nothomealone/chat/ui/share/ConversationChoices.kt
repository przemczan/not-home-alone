package com.nothomealone.chat.ui.share

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.ui.ConversationIcon
import com.nothomealone.chat.ui.conversationTitle
import com.nothomealone.settings.RadioMark
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

// The conversation picker's rows, shared by Send to (design 7.8) and Send to chat (docs/chat/spec.md).

/**
 * A few conversations on the surface (`.rows.inset`) in a column, not a lazy list, for a sheet that scrolls
 * itself: hairlines around them, each a [ConversationChoice]; a screen reader hears one radio group.
 */
@Composable
internal fun ConversationChoiceGroup(
    rows: List<ConversationRow>,
    selected: String?,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth().selectableGroup()) {
        ChoicesHairline()
        rows.forEachIndexed { index, row ->
            key(row.conversation.id) {
                Column(modifier = Modifier.background(NhaTheme.colors.card)) {
                    if (index > 0) ChoicesInsetDivider()
                    ConversationChoice(
                        row = row,
                        selected = row.conversation.id == selected,
                        onSelect = { onSelect(row.conversation.id) },
                    )
                }
            }
        }
        ChoicesHairline()
    }
}

/** A conversation as a radio button: its icon, its name and the radio at its end, shaded while chosen. */
@Composable
internal fun ConversationChoice(
    row: ConversationRow,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .selectable(
                    selected = selected,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = onSelect,
                ).background(
                    when {
                        pressed -> colors.accentPressed
                        selected -> colors.rowSelected
                        else -> colors.card
                    },
                ).padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ConversationIcon(kind = row.conversation.kind, partner = row.partner)
        Text(
            text = conversationTitle(row),
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightMedium,
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        RadioMark(selected = selected)
    }
}

/** The surface's edge above the first row and under the last. */
@Composable
internal fun ChoicesHairline() {
    Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.border))
}

/** A hairline from where the rows' text starts: the row's padding, the 40 dp icon and the gap after it. */
@Composable
internal fun ChoicesInsetDivider() {
    Box(
        modifier =
            Modifier
                .padding(start = NhaSpacing.space18)
                .fillMaxWidth()
                .height(NhaBorderWidth.borderWidth)
                .background(NhaTheme.colors.borderSubtle),
    )
}
