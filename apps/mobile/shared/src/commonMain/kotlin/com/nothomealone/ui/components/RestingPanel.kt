package com.nothomealone.ui.components

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.mobile_components_dock_fold_panel
import com.nothomealone.resources.mobile_components_dock_open_panel
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.tappable
import org.jetbrains.compose.resources.stringResource

/** How much of a [RestingPanel] shows over a map (docs/mobile-app/ui-guidelines.md, section 5). */
enum class PanelView {
    /** One line, which leaves most of the screen to the map. */
    Folded,

    /** The list or the details, on at most half the screen with the dock. */
    Open,

    /** The panel and the tabs step aside; the dock's row stays. */
    OnlyMap,
    ;

    /** The view a pull up on the handle leads to. */
    internal val up: PanelView get() = if (this == OnlyMap) Folded else Open

    /** The view a pull down on the handle leads to. */
    internal val down: PanelView get() = if (this == Open) Folded else OnlyMap
}

/**
 * The panel that rests above the [Dock]'s row on a screen whose content is a map. Unlike a [DockPanel] it has no
 * scrim and needs no answer: the map stays in use. A [DockPanel] that opens takes its place meanwhile.
 *
 * The handle moves between the views, and so does the arrow. Back folds the panel, or brings it back over the map.
 */
class RestingPanel(
    /** The heading of the open panel, and what screen readers call it. */
    val title: String,
    val view: PanelView,
    val onViewChange: (PanelView) -> Unit,
    /** The line under the open panel's title. */
    val supporting: String? = null,
    /**
     * Without a heading neither view has an arrow, and what the folded panel shows stays above the open one's content,
     * as the dates of a history do.
     */
    val heading: Boolean = true,
    /**
     * Given for a form over the map ([restingForm]): the panel stays open, without a handle, also while the member types,
     * and the dock's cross and Back ask to close it.
     */
    internal val onClose: (() -> Unit)? = null,
    /** The one line of the folded panel, at most 60 dp high. */
    val folded: @Composable () -> Unit,
    /** What the open panel shows under its heading. It scrolls when it is taller than its share of the screen. */
    val open: @Composable ColumnScope.() -> Unit,
) {
    /** Whether Back does something to the panel ([back]) before it leaves the screen. */
    internal val takesBack: Boolean get() = onClose != null || view != PanelView.Folded

    internal fun back() = if (onClose != null) onClose() else onViewChange(PanelView.Folded)
}

/**
 * A form that rests over the map it is about, such as a place's: the map stays bright and in use while the [content]
 * changes what it shows. Its [title] is what the screen's header says. The cross and Back call [onClose], which asks
 * first when there are unsaved changes ([discardPanel]).
 */
fun restingForm(
    title: String,
    onClose: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
): RestingPanel = RestingPanel(title, PanelView.Open, onViewChange = {}, onClose = onClose, folded = {}, open = content)

/** The height the dock may take, noted as it is measured: its panel is measured after it, in the same pass. */
internal class DockRoom {
    private var height = 0

    fun Modifier.noted(): Modifier =
        layout { measurable, constraints ->
            height = constraints.maxHeight
            val placeable = measurable.measure(constraints)
            layout(placeable.width, placeable.height) { placeable.place(0, 0) }
        }

    /** At most half of the noted height while [resting], so the map keeps the other half. */
    fun Modifier.atMostHalf(resting: Boolean): Modifier =
        layout { measurable, constraints ->
            val most = if (resting) minOf(constraints.maxHeight, height / 2) else constraints.maxHeight
            val placeable = measurable.measure(constraints.copy(minHeight = 0, maxHeight = most))
            layout(placeable.width, placeable.height) { placeable.place(0, 0) }
        }
}

/** The [panel] as drawn above the dock's row, or nothing while there is none or only the map shows. */
@Composable
internal fun RestingPanelContent(
    panel: RestingPanel?,
    modifier: Modifier = Modifier,
) {
    val motion =
        if (NhaTheme.reducedMotion) {
            Modifier
        } else {
            Modifier.animateContentSize(tween(NhaDuration.durationSlow, easing = NhaEasing.easeSheet))
        }
    val name = panel?.takeIf { it.view == PanelView.Open }?.title
    Column(modifier = modifier.fillMaxWidth().semantics { if (name != null) paneTitle = name }.then(motion)) {
        if (panel == null || panel.view == PanelView.OnlyMap) return@Column
        if (panel.onClose == null) PanelHandle(panel)
        when {
            panel.onClose != null -> {
                Spacer(modifier = Modifier.height(NhaSpacing.space2))
            }

            !panel.heading -> {
                panel.folded()
            }

            panel.view == PanelView.Folded -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(modifier = Modifier.weight(1f)) { panel.folded() }
                    PanelArrow(panel, Modifier.padding(end = NhaSpacing.space2))
                }
            }

            else -> {
                PanelTitle(
                    title = panel.title,
                    supporting = panel.supporting,
                    trailing = { PanelArrow(panel) },
                )
            }
        }
        if (panel.view == PanelView.Open) {
            Column(
                modifier =
                    Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .fillMaxWidth()
                        .padding(bottom = NhaSpacing.space1),
                content = panel.open,
            )
        }
    }
}

/**
 * The folded panel's one line where it is about one thing, such as a person or a place: a [lead], a [title] and a
 * [supporting] line, no higher than the 60 dp the panel has. At large text the supporting line waits in the open panel.
 */
@Composable
fun RestingPanelLine(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    lead: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .tappable(onClick = onClick)
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space2, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        lead?.invoke()
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = DesignLook.rowTitle,
                color = NhaTheme.colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (supporting != null && LocalDensity.current.fontScale < LARGE_TEXT) {
                Text(
                    text = supporting,
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** From this text size on, two lines no longer fit the folded panel. */
private const val LARGE_TEXT = 1.3f

/** What a tap on the handle or the arrow does in this panel's view, as screen readers say it. */
private val RestingPanel.toggleLabel: String
    @Composable get() =
        stringResource(
            if (view == PanelView.Open) Res.string.mobile_components_dock_fold_panel else Res.string.mobile_components_dock_open_panel,
        )

private fun RestingPanel.toggle() = onViewChange(if (view == PanelView.Open) PanelView.Folded else PanelView.Open)

/** The handle: a pull moves one view up or down, a tap does what the arrow does. */
@Composable
private fun PanelHandle(panel: RestingPanel) {
    val latest by rememberUpdatedState(panel)
    val label = panel.toggleLabel
    val farEnough = with(LocalDensity.current) { NhaSpacing.space4.toPx() }
    var pulled by remember { mutableFloatStateOf(0f) }
    Box(
        modifier =
            Modifier
                .fillMaxWidth()
                // Without an arrow it is the only thing to tap.
                .height(if (panel.heading) NhaSpacing.space5 else NhaSpacing.space12)
                .draggable(
                    state = rememberDraggableState { pulled += it },
                    orientation = Orientation.Vertical,
                    onDragStarted = { pulled = 0f },
                    onDragStopped = {
                        when {
                            pulled <= -farEnough -> latest.onViewChange(latest.view.up)
                            pulled >= farEnough -> latest.onViewChange(latest.view.down)
                        }
                    },
                ).tappable { latest.toggle() }
                // The arrow says it to screen readers where there is one.
                .then(if (panel.heading) Modifier.clearAndSetSemantics {} else Modifier.semantics { contentDescription = label }),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier =
                Modifier
                    .size(width = NhaSpacing.space10, height = NhaSpacing.space1)
                    .background(NhaTheme.colors.input, CircleShape),
        )
    }
}

@Composable
private fun PanelArrow(
    panel: RestingPanel,
    modifier: Modifier = Modifier,
) {
    UnstyledButton(
        onClick = { panel.toggle() },
        role = Role.Button,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier = modifier.size(NhaSpacing.controlLg).clip(CircleShape),
    ) {
        Icon(
            icon = if (panel.view == PanelView.Open) Res.drawable.ic_chevron_down else Res.drawable.ic_chevron_up,
            contentDescription = panel.toggleLabel,
            tint = NhaTheme.colors.foreground,
        )
    }
}
