package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import com.composeunstyled.Text
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** A card of rows, as the design's `.card.rows`: put a [RowDivider] between each two. */
@Composable
internal fun SettingsCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(modifier = modifier.fillMaxWidth(), content = content)
}

/** The hairline between a card's rows. */
@Composable
internal fun RowDivider() {
    Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.borderSubtle))
}

/** A choice of a [ChoiceList]: its [title], an optional [supportingText] and [icon]. */
internal class Choice<T>(
    val value: T,
    val title: String,
    val supportingText: String? = null,
    val icon: DrawableResource? = null,
)

/**
 * The rows of a sheet that picks one of [choices], as the design's Theme and Language sheets: each row
 * the width of the sheet, with its icon, its text and the radio at its end, and the chosen row shaded.
 * A screen reader hears one radio group, each row a radio button with its selected state.
 */
@Composable
internal fun <T> ChoiceList(
    choices: List<Choice<T>>,
    selected: T,
    onChoose: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth().selectableGroup()) {
        choices.forEach { choice ->
            ChoiceRow(choice = choice, selected = choice.value == selected, onClick = { onChoose(choice.value) })
        }
    }
}

@Composable
private fun <T> ChoiceRow(
    choice: Choice<T>,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = if (choice.supportingText != null && choice.icon != null) NhaSpacing.space18 else NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .selectable(
                    selected = selected,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = onClick,
                ).background(
                    when {
                        pressed -> colors.accentPressed
                        selected -> colors.rowSelected
                        else -> Color.Transparent
                    },
                ).padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        choice.icon?.let { Icon(icon = it, contentDescription = null, tint = colors.mutedForeground) }
        Column(modifier = Modifier.weight(1f)) {
            Text(text = choice.title, style = NhaTheme.typography.body, color = colors.foreground)
            choice.supportingText?.let { Text(text = it, style = NhaTheme.typography.bodySm, color = colors.mutedForeground) }
        }
        RadioMark(selected = selected)
    }
}

/** The design's `.rd`: a 24 dp circle, ringed in the indicator colour with a dot when chosen. */
@Composable
internal fun RadioMark(selected: Boolean) {
    val colors = NhaTheme.colors
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space6)
                .background(colors.card, CircleShape)
                .border(NhaSpacing.space0Point5, if (selected) colors.indicator else colors.input, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) Box(modifier = Modifier.size(NhaSpacing.space2Point5).background(colors.indicator, CircleShape))
    }
}
