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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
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
    /** How it looks while the tabs are edited, which shows nothing new; null while they aren't. */
    val swap: SwapPlace? = null,
    /** For the whole tab, such as [swapCell]. */
    val modifier: Modifier = Modifier,
    val onClick: () -> Unit,
)

/**
 * The main screens under the dock's row, sharing its width: evenly, or where a label needs more than its share, such as
 * "Kalendarz", each by its label. Labels that still don't fit get smaller, and only when that isn't enough, as at the
 * largest text sizes, the active tab alone keeps its label; screen readers still say every one. While the tabs are
 * edited, those that stay take only the room they need.
 */
@Composable
internal fun DockTabs(
    tabs: List<DockTab>,
    modifier: Modifier = Modifier,
) {
    val measurer = rememberTextMeasurer()
    val text = NhaTheme.typography.label
    val label = remember(text) { text.copy(fontSize = text.fontSize * TAB_LABEL, fontWeight = NhaFontWeight.weightRegular) }
    val styles = remember(label) { listOf(label, label.copy(fontSize = label.fontSize * SMALLER_LABEL)) }
    val density = LocalDensity.current
    val edited = tabs.any { it.swap != null }
    // The outlines of edited tabs stand apart from each other and from the dock's side.
    val side = if (edited) NhaSpacing.space1Point5 else NhaSpacing.space0
    BoxWithConstraints(modifier = modifier.fillMaxWidth().padding(start = side, end = side, bottom = NhaSpacing.space1Point5)) {
        val room = constraints.maxWidth
        val fit =
            remember(tabs.map { it.label to it.stays }, room, styles, density) {
                val gap = with(density) { LabelGap.roundToPx() }
                val spaces = with(density) { (EditGap * (tabs.size - 1)).roundToPx() }
                val narrowest = with(density) { MinimumTouchTarget.roundToPx() }
                styles.firstNotNullOfOrNull { style ->
                    val labels = tabs.map { measurer.measure(it.label, style, maxLines = 1, density = density).size.width }
                    val widths =
                        if (edited) {
                            editedTabWidths(labels, tabs.map { it.stays }, room - spaces, gap, narrowest)
                        } else {
                            tabWidths(labels, room, gap, narrowest)
                        }
                    widths?.let { TabLabelsFit(style, it) }
                }
            }
        val allFit = fit != null
        // Every other tab still gets a full touch target beside the active one's label.
        val widest = maxWidth - LabelInset * 2 - MinimumTouchTarget * (tabs.size - 1)
        // The active label takes its own width, so at either end it needs room to the dock's rounded side.
        val inset = if (allFit || edited) NhaSpacing.space0 else LabelInset
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = inset),
            horizontalArrangement = Arrangement.spacedBy(if (edited) EditGap else NhaSpacing.space0),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            tabs.forEachIndexed { index, tab ->
                val width =
                    when {
                        fit != null -> Modifier.weight(fit.widths[index].toFloat())
                        tab.selected -> Modifier.widthIn(min = MinimumTouchTarget, max = widest)
                        else -> Modifier.weight(1f)
                    }
                val whole = width.then(tab.modifier)
                val style = fit?.style ?: label
                if (tab.swap == null) {
                    DockTabItem(tab = tab, showLabel = allFit || tab.selected, labelStyle = style, modifier = whole)
                } else {
                    EditedTab(tab = tab, place = tab.swap, showLabel = allFit, labelStyle = style, modifier = whole)
                }
            }
        }
    }
}

private val LabelInset = NhaSpacing.space3

/** Between two labels that both fill their tab. */
private val LabelGap = NhaSpacing.space1

/** Between two edited tabs. */
private val EditGap = NhaSpacing.space1

private val DockTab.stays: Boolean get() = swap?.look == SwapLook.Stays

/** A tab's label, as a share of the other labels' size: 12 sp of 14. */
private const val TAB_LABEL = 12f / 14f

/** The smaller label where the usual one doesn't fit, as a share of it: 11 sp of 12. */
private const val SMALLER_LABEL = 11f / 12f

/** The [style] in which every tab's label fits, and the tabs' [widths] in pixels then. */
private class TabLabelsFit(
    val style: TextStyle,
    val widths: List<Int>,
)

/**
 * The tabs' widths in [room] for [labels] this wide, [gap] apart and never under [narrowest]: even ones when each label
 * fits in its share, else each label's own with what is left shared out; null when they don't fit.
 */
internal fun tabWidths(
    labels: List<Int>,
    room: Int,
    gap: Int,
    narrowest: Int,
): List<Int>? {
    val share = room / labels.size
    if (labels.all { it <= share }) return labels.map { share }
    val needed = labels.map { maxOf(it + gap, narrowest) }
    val left = room - needed.sum()
    return if (left < 0) null else needed.map { it + left / labels.size }
}

/** The edited tabs' widths: those that stay are as narrow as they can be, and the others share the rest. */
internal fun editedTabWidths(
    labels: List<Int>,
    stays: List<Boolean>,
    room: Int,
    gap: Int,
    narrowest: Int,
): List<Int>? {
    val staying = labels.indices.filter { stays[it] }.associateWith { maxOf(labels[it] + gap, narrowest) }
    val places = labels.indices - staying.keys
    if (places.isEmpty()) return tabWidths(labels, room, gap, narrowest)
    val widths = tabWidths(places.map { labels[it] }, room - staying.values.sum(), gap, narrowest) ?: return null
    return labels.indices.map { staying[it] ?: widths[places.indexOf(it)] }
}

@Composable
private fun EditedTab(
    tab: DockTab,
    place: SwapPlace,
    showLabel: Boolean,
    labelStyle: TextStyle,
    modifier: Modifier,
) = SwapPlaceBox(place, tab.onClick, SwapPlaceSize.Tab, modifier.heightIn(min = NhaSpacing.dockTabHeight)) { color ->
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
    ) {
        Box(modifier = Modifier.height(NhaSpacing.space7), contentAlignment = Alignment.Center) {
            Icon(icon = place.face?.icon ?: tab.icon, contentDescription = null, tint = color)
        }
        if (showLabel) {
            Text(
                text = place.face?.label ?: tab.label,
                style = labelStyle,
                color = color,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun DockTabItem(
    tab: DockTab,
    showLabel: Boolean,
    labelStyle: TextStyle,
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
                modifier = Modifier.size(width = NhaSpacing.space13, height = NhaSpacing.space7),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    icon = tab.icon,
                    contentDescription = null,
                    tint = if (tab.selected) colors.indicator else colors.mutedForeground,
                )
                if (tab.count > 0) {
                    Count(
                        count = tab.count,
                        modifier = Modifier.align(Alignment.TopStart).countAnchor().clearOfIcon(),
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
                    style = labelStyle,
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
        layout(0, 0) {
            placeable.placeRelative(
                (NhaSpacing.space7 - MarkClearance).roundToPx(),
                NhaSpacing.space1Point5.roundToPx() - placeable.height / 2,
            )
        }
    }

/** The dock's surface around a tab's count, as a [Dot] has its own ring: the count would else run into the selected tab's icon, orange as they are. */
private val MarkClearance = NhaSpacing.space0Point5

@Composable
private fun Modifier.clearOfIcon(): Modifier = background(NhaTheme.colors.dock.copy(alpha = 1f), CircleShape).padding(MarkClearance)
