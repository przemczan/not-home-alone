package com.nothomealone.ui.components

import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.util.lerp
import androidx.compose.ui.zIndex
import kotlin.math.roundToInt

/**
 * How the [Dock]'s parts trade places with its panel: what the panel replaces gives up its height exactly as the panel
 * rises, and gets it back as the panel sinks, so the dock only grows as a panel opens and only shrinks as it closes.
 *
 * Each part has whole pixels. What their rounding cuts off is noted here, and the panel, which is measured after them
 * in the same pass, makes up for it: else the dock's top would tremble by a pixel.
 */
internal class DockTrade(
    private val state: DockState,
) {
    private var rowsCut = 0f
    private var tabsCut = 0f
    private var restingCut = 0f

    /** The [RestingPanel]'s height before a panel took its place. */
    private var restingPanelHeight: Int? = null

    /** The height of a panel [whole] pixels high, as much of it as shows now. */
    fun panelHeight(whole: Int): Int {
        val share = state.openShare
        return if (share == 1f) whole else (whole * share + rowsCut + tabsCut + restingCut).roundToInt()
    }

    /** For the tabs, which step aside for a panel while [givesWay]. */
    fun Modifier.tabs(givesWay: Boolean): Modifier =
        clippedWhile(givesWay)
            .layout { measurable, constraints ->
                val tabs = measurable.measure(constraints)
                val exact = if (givesWay) tabs.height * (1f - state.openShare) else tabs.height.toFloat()
                val height = exact.roundToInt()
                tabsCut = exact - height
                layout(tabs.width, height) { tabs.place(0, height - tabs.height) }
            }.fadingOut(givesWay)

    /** For the resting panel, whose place every panel takes. */
    fun Modifier.restingPanel(givesWay: Boolean): Modifier =
        clipToBounds()
            .layout { measurable, constraints ->
                val most =
                    if (givesWay) {
                        minOf(
                            restingPanelHeight ?: (constraints.maxHeight / 2),
                            constraints.maxHeight,
                        )
                    } else {
                        constraints.maxHeight
                    }
                val panel = measurable.measure(constraints.copy(minHeight = 0, maxHeight = most))
                if (!givesWay) restingPanelHeight = panel.height
                val exact = if (givesWay) panel.height * (1f - state.openShare) else panel.height.toFloat()
                val height = exact.roundToInt()
                restingCut = exact - height
                layout(panel.width, height) { panel.place(0, height - panel.height) }
            }.fadingOut(givesWay)

    /**
     * The dock's row: the screen's own, or the [panelRow] it turns into as the panel rises. With neither, as under More,
     * it goes away. The one on its way out can't be used any more.
     */
    @Composable
    fun Rows(
        screenRow: (@Composable () -> Unit)?,
        panelRow: (@Composable () -> Unit)?,
        /** Whether the panel takes the screen's row away. */
        givesWay: Boolean,
        /** Whether the panel is on its way out. */
        closing: Boolean,
    ) {
        Layout(
            modifier = Modifier.clippedWhile(givesWay),
            contents =
                listOf(
                    {
                        if (screenRow != null) {
                            Column(Modifier.fadingOut(givesWay).usable(!givesWay || closing)) { screenRow() }
                        }
                    },
                    {
                        if (panelRow != null) {
                            Column(Modifier.graphicsLayer { alpha = state.openShare }.usable(!closing)) { panelRow() }
                        }
                    },
                ),
        ) { (screenRows, panelRows), constraints ->
            val loose = constraints.copy(minHeight = 0)
            val screen = screenRows.map { it.measure(loose) }
            val panel = panelRows.map { it.measure(loose) }
            val exact = lerp(screen.height.toFloat(), panel.height.toFloat(), if (givesWay) state.openShare else 0f)
            val height = exact.roundToInt()
            rowsCut = exact - height
            // Both stand on the tabs, so neither moves as the other comes.
            layout(constraints.maxWidth, height) { (screen + panel).forEach { it.place(0, height - it.height) } }
        }
    }

    /** Not at rest, where a tab's count at large text stands out over the row above. */
    private fun Modifier.clippedWhile(givesWay: Boolean): Modifier = if (givesWay) clipToBounds() else this

    private fun Modifier.fadingOut(givesWay: Boolean): Modifier = if (givesWay) graphicsLayer { alpha = 1f - state.openShare } else this
}

private val List<Placeable>.height: Int get() = maxOfOrNull { it.height } ?: 0

/** Above a part that isn't [usable], which takes no taps and no focus, and isn't read out. */
internal fun Modifier.usable(usable: Boolean): Modifier =
    zIndex(if (usable) 1f else 0f).then(if (usable) Modifier else Modifier.outOfReach().withoutTaps())

/** Neither focus nor a screen reader finds the content. */
internal fun Modifier.outOfReach(): Modifier =
    clearAndSetSemantics {}
        .focusProperties { onEnter = { cancelFocusChange() } }
        .focusGroup()

private fun Modifier.withoutTaps(): Modifier =
    pointerInput(Unit) {
        awaitPointerEventScope {
            while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
        }
    }
