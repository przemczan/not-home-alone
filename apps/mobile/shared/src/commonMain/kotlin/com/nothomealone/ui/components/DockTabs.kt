package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** One main screen in the [Dock]'s tabs. */
class DockTab(
    val label: String,
    val icon: DrawableResource,
    val selected: Boolean,
    /** What is new there, as a number; none for 0. */
    val count: Int = 0,
    /** What is new there when it has no number, as screen readers say it, such as "New in the app". It shows as a dot. */
    val news: String? = null,
    val onClick: () -> Unit,
)

/**
 * The main screens under the dock's row, sharing its width. When the labels don't all fit on one line, as
 * at the largest text sizes, only the active tab keeps its label; screen readers still say every one.
 */
@Composable
internal fun DockTabs(
    tabs: List<DockTab>,
    modifier: Modifier = Modifier,
) {
    val measurer = rememberTextMeasurer()
    val style = NhaTheme.typography.label.copy(fontWeight = NhaFontWeight.weightSemibold)
    val density = LocalDensity.current
    BoxWithConstraints(modifier = modifier.fillMaxWidth().padding(bottom = NhaSpacing.space1Point5)) {
        val share = constraints.maxWidth / tabs.size
        val allFit =
            remember(tabs.map { it.label }, share, style, density) {
                tabs.all { measurer.measure(it.label, style, maxLines = 1, density = density).size.width <= share }
            }
        // Every other tab still gets a full touch target beside the active one's label.
        val widest = maxWidth - LabelInset * 2 - MinimumTouchTarget * (tabs.size - 1)
        // The active label takes its own width, so at either end it needs room to the dock's rounded side.
        val inset = if (allFit) NhaSpacing.space0 else LabelInset
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = inset), verticalAlignment = Alignment.CenterVertically) {
            tabs.forEach { tab ->
                val width = if (tab.selected && !allFit) Modifier.widthIn(min = MinimumTouchTarget, max = widest) else Modifier.weight(1f)
                DockTabItem(tab = tab, showLabel = allFit || tab.selected, modifier = width)
            }
        }
    }
}

private val LabelInset = NhaSpacing.space3

@Composable
private fun DockTabItem(
    tab: DockTab,
    showLabel: Boolean,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    UnstyledButton(
        onClick = tab.onClick,
        role = Role.Tab,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            modifier
                .heightIn(min = NhaSpacing.dockTabHeight)
                .nhaFocusRing(interactionSource, CircleShape)
                .semantics {
                    selected = tab.selected
                    if (!showLabel) contentDescription = tab.label
                },
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
        ) {
            Box(
                modifier =
                    Modifier
                        .size(width = NhaSpacing.space13, height = NhaSpacing.space7)
                        .background(if (tab.selected) colors.accentPressed else Color.Transparent, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    icon = tab.icon,
                    contentDescription = null,
                    tint = if (tab.selected) colors.foreground else colors.mutedForeground,
                )
                if (tab.count > 0) {
                    Count(
                        count = tab.count,
                        modifier = Modifier.align(Alignment.TopStart).countAnchor(),
                        // At large text a longer one would cover the next tab's icon.
                        max = if (largeText) 9 else 99,
                    )
                } else if (tab.news != null) {
                    Dot(
                        Modifier
                            .align(Alignment.TopEnd)
                            .padding(end = NhaSpacing.space2Point5)
                            .semantics { contentDescription = tab.news },
                    )
                }
            }
            if (showLabel) {
                Text(
                    text = tab.label,
                    style = NhaTheme.typography.label,
                    fontWeight = if (tab.selected) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                    color = if (tab.selected) colors.foreground else colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Places a tab's count over the icon's top end, whole at any text size: it grows around the same line. */
private fun Modifier.countAnchor(): Modifier =
    layout { measurable, _ ->
        val placeable = measurable.measure(Constraints())
        layout(0, 0) { placeable.placeRelative(NhaSpacing.space7.roundToPx(), NhaSpacing.space1Point5.roundToPx() - placeable.height / 2) }
    }
