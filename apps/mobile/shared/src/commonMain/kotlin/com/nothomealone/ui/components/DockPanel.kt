package com.nothomealone.ui.components

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_dock_discard
import com.nothomealone.resources.mobile_components_dock_discard_text
import com.nothomealone.resources.mobile_components_dock_discard_title
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** Let go with less than this share of the panel showing, it closes. */
private const val CLOSE_BELOW_SHARE = 0.7f

/** Flung down faster than this, in dp a second, the panel closes wherever it is. */
private val CloseFlingSpeed: Dp = 800.dp

/**
 * What opens upwards from the [Dock]: options, details, a form or a question.
 *
 * The panel is still drawn while it closes, after the screen has let go of what it showed: its [content] and
 * its [row] must hold the values they draw, not read them from state that is null by then.
 */
class DockPanel(
    /** Says which panel it is: a new key is another panel, which starts with fresh state. */
    val key: Any,
    /** What screen readers call the panel. A [PanelTitle] in the [content] shows it. */
    val title: String,
    /** The panel asks to be closed: the screen sets another panel, such as the one before it, or none. */
    val onClose: () -> Unit,
    /** The panel's own dock row, such as a form's Save. Without one the screen's row stays. */
    val row: (@Composable () -> Unit)? = null,
    /** A form that changed: it asks before it closes. */
    val hasUnsavedChanges: Boolean = false,
    /** What that question says, where "Discard your changes?" isn't enough. */
    val discard: DiscardWords? = null,
    /** A long form's or list's panel, as high as the screen allows whatever its content. */
    val fullHeight: Boolean = false,
    /** The panel stands on the tabs, as More does: the screen's row is away while it is open, and the tabs stay under a [row] of its own. */
    val standsOnTabs: Boolean = false,
    /** Whether a swipe down closes it, for which it has a handle; not where tiles are dragged. */
    val swipeCloses: Boolean = true,
    /** The tiles dragged in the panel and between it and the tabs. */
    val swap: SwapTiles? = null,
    /** Opens over the dock's field while the member types in it: the keyboard and the focus stay. */
    val keepsTyping: Boolean = false,
    /** Shows something only once, such as a link: nothing but the wide button of its own [row] closes it. */
    val locked: Boolean = false,
    /** Kept by a form whose pickers open over it, so it comes back where it was; else each opening starts at the top. */
    val scroll: ScrollState? = null,
    /** What the panel shows. It scrolls when it is taller than the screen allows. */
    val content: @Composable ColumnScope.() -> Unit,
)

private val DockPanel.closesBySwipe: Boolean get() = swipeCloses && !locked

/** The question before a form's changes go: the act in the [title], what goes in its [text], and its two answers. */
class DiscardWords(
    val title: String,
    val text: String,
    val act: String,
    val keep: String,
)

/** The panel in a [Dock]: which one shows, how much of it, and whether it asks about unsaved changes. */
@Stable
internal class DockPanelLayer(
    private val state: DockState,
) {
    private var open: DockPanel? by mutableStateOf(null)
    private var leaving: DockPanel? = null

    /** Whether the panel asks if its changes may go. */
    var asking by mutableStateOf(false)
        private set

    var dragging by mutableStateOf(false)
        private set

    /** What waits for the panel to be gone, as [closeThen] was asked. */
    private var afterClose: (() -> Unit)? = null

    /** Lets go of the dock's field, whose results a [DockPanel.keepsTyping] panel shows. */
    var stopTyping: () -> Unit = {}

    /** The whole panel's height in pixels, as last measured. */
    var height by mutableFloatStateOf(0f)

    /** The open panel, or the one on its way out. */
    val shown: DockPanel? get() = open ?: leaving.takeIf { state.panelShown }

    /** The row the panel shown puts in the dock, or null for the screen's own. */
    val row: (@Composable () -> Unit)? get() =
        shown?.let { panel -> if (asking) ({ DiscardRow(panel.discard, onDiscard = ::discard, onKeep = ::close) }) else panel.row }

    fun update(panel: DockPanel?) {
        if (panel?.key != open?.key) dragging = false
        // The question stays while the panel it closed sinks, so the form doesn't show again.
        if (panel != null && (panel.key != open?.key || !panel.hasUnsavedChanges)) asking = false
        open = panel
        if (panel != null) leaving = panel
    }

    /** Closes the topmost layer: the question about unsaved changes, else the panel. */
    fun close() {
        val panel = open ?: return
        when {
            asking -> {
                asking = false
            }

            panel.locked -> {
                Unit
            }

            panel.hasUnsavedChanges -> {
                asking = true
            }

            else -> {
                panel.onClose()
                // So a second tap on the field gives it the focus again, which shows the results again.
                if (panel.keepsTyping) stopTyping()
            }
        }
    }

    /** Closes the open panel, then does [act] once it is gone, or once the panel it goes back to shows. */
    fun closeThen(act: () -> Unit) {
        if (shown == null) return act()
        afterClose = act
        open?.onClose()
    }

    /** Does what waited for the panel to close. */
    fun actAfterClose() {
        val act = afterClose ?: return
        afterClose = null
        act()
    }

    private fun discard() {
        open?.onClose()
    }

    suspend fun settle(reducedMotion: Boolean) {
        val target = if (open == null) 0f else 1f
        if (reducedMotion) {
            state.openShare = target
        } else {
            val duration = if (open == null) NhaDuration.durationExit else NhaDuration.durationSlow
            animate(state.openShare, target, animationSpec = tween(duration, easing = NhaEasing.easeSheet)) { value, _ ->
                state.openShare = value
            }
        }
        if (open == null) {
            state.panelShown = false
            leaving = null
            asking = false
            actAfterClose()
        }
    }

    /** Moves the panel with the finger, down for a positive [pixels], and says how much of it that took. */
    fun drag(pixels: Float): Float {
        if (open?.closesBySwipe != true || height <= 0f) return 0f
        val before = state.openShare
        val after = (before - pixels / height).coerceIn(0f, 1f)
        if (after == before) return 0f
        dragging = true
        state.openShare = after
        return (before - after) * height
    }

    /** Lets go of the panel, which closes or rises again. */
    fun release(
        velocity: Float,
        closeVelocity: Float,
    ) {
        if (!dragging) return
        dragging = false
        if (velocity > closeVelocity || (velocity > -closeVelocity && state.openShare < CLOSE_BELOW_SHARE)) close()
    }
}

/** Keeps the [DockPanelLayer] of [panel], and moves it as the panel opens, closes and is let go of. */
@Composable
internal fun rememberDockPanelLayer(
    state: DockState,
    panel: DockPanel?,
): DockPanelLayer {
    val layer =
        remember(state) {
            state.panelLayer ?: DockPanelLayer(state).also {
                // A panel that is there from the start, as after the app was restored, doesn't rise again.
                state.openShare = if (panel == null) 0f else 1f
                state.panelLayer = it
            }
        }
    layer.update(panel)
    // Once composed: the layout around the dock, whose scrim follows it, misses a change made while it is first composed.
    SideEffect { if (panel != null) state.panelShown = true }
    val reducedMotion = NhaTheme.reducedMotion
    LaunchedEffect(layer, panel == null, layer.dragging) {
        if (!layer.dragging) layer.settle(reducedMotion)
    }
    // A panel that closes into the one before it is gone as soon as that one shows.
    LaunchedEffect(layer, panel?.key) { if (panel != null) layer.actAfterClose() }
    return layer
}

/** The [panel] as drawn above the dock's row: a handle, then its content or the question about unsaved changes. */
@Composable
internal fun DockPanelContent(
    layer: DockPanelLayer,
    panel: DockPanel,
    trade: DockTrade,
    modifier: Modifier = Modifier,
) {
    val closeVelocity = with(LocalDensity.current) { CloseFlingSpeed.toPx() }
    val focusManager = LocalFocusManager.current
    // A field being typed in lets go of the keyboard as the question hides it.
    LaunchedEffect(layer.asking) { if (layer.asking) focusManager.clearFocus() }
    val name = if (layer.asking) panel.discard?.title ?: stringResource(Res.string.mobile_components_dock_discard_title) else panel.title
    val entrance = key(panel.key) { rememberLoadedEntrance() }
    Column(
        modifier =
            Modifier
                .rising(layer, trade, entrance)
                .then(modifier)
                .fillMaxWidth()
                .semantics {
                    paneTitle = name
                    if (!panel.locked) {
                        dismiss {
                            layer.close()
                            true
                        }
                    }
                },
    ) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .height(NhaSpacing.space7)
                    .draggable(
                        state = rememberDraggableState { layer.drag(it) },
                        orientation = Orientation.Vertical,
                        onDragStopped = { velocity -> layer.release(velocity, closeVelocity) },
                    ),
            contentAlignment = Alignment.Center,
        ) {
            if (panel.closesBySwipe) {
                Box(
                    modifier =
                        Modifier
                            .size(width = NhaSpacing.space10, height = NhaSpacing.space1)
                            .background(NhaTheme.colors.input, CircleShape),
                )
            }
        }
        val pull = remember(layer, closeVelocity) { PullDownToClose(layer, closeVelocity) }
        // The form stays composed behind the question, unseen, so it comes back as it was left.
        key(panel.key) {
            Column(
                modifier =
                    Modifier
                        .then(if (layer.asking) Modifier.unplaced() else Modifier)
                        .weight(1f, fill = false)
                        .nestedScroll(pull)
                        .verticalScroll(panel.scroll ?: rememberScrollState())
                        .fillMaxWidth()
                        .then(with(entrance) { Modifier.fadesIn() })
                        .padding(bottom = NhaSpacing.space1),
            ) {
                CompositionLocalProvider(LocalLoadedEntrance provides entrance) { panel.content(this) }
            }
        }
        if (layer.asking) {
            PanelTitle(name)
            PanelText(panel.discard?.text ?: stringResource(Res.string.mobile_components_dock_discard_text))
        }
    }
}

/** The dock's row while the panel asks about unsaved changes: the cross returns to the form. */
@Composable
private fun DiscardRow(
    words: DiscardWords?,
    onDiscard: () -> Unit,
    onKeep: () -> Unit,
) {
    DockButtonRow(
        text = words?.act ?: stringResource(Res.string.mobile_components_dock_discard),
        onClick = onDiscard,
        destructive = true,
        choices = listOfNotNull(words?.let { DockChoice(it.keep, onKeep) }),
    )
}

/** Shows only the top share of the panel, so it rises out of the dock's row and sinks back into it. */
private fun Modifier.rising(
    layer: DockPanelLayer,
    trade: DockTrade,
    entrance: LoadedEntrance,
): Modifier =
    clipToBounds().layout { measurable, constraints ->
        val placeable = measurable.measure(constraints.copy(minHeight = 0))
        val height = entrance.easedHeight(placeable.height)
        layer.height = height.toFloat()
        layout(placeable.width, trade.panelHeight(height)) { placeable.place(0, 0) }
    }

/** Keeps the content but doesn't show it: it takes no room, and neither focus nor a screen reader finds it. */
private fun Modifier.unplaced(): Modifier =
    outOfReach()
        .layout { measurable, constraints ->
            measurable.measure(constraints)
            layout(0, 0) {}
        }

/** Pulls the panel down once its content is at its top, and back up before the content scrolls. */
private class PullDownToClose(
    private val layer: DockPanelLayer,
    private val closeVelocity: Float,
) : NestedScrollConnection {
    override fun onPreScroll(
        available: Offset,
        source: NestedScrollSource,
    ): Offset = if (available.y < 0 && layer.dragging) Offset(0f, layer.drag(available.y)) else Offset.Zero

    override fun onPostScroll(
        consumed: Offset,
        available: Offset,
        source: NestedScrollSource,
    ): Offset = if (available.y > 0 && source == NestedScrollSource.UserInput) Offset(0f, layer.drag(available.y)) else Offset.Zero

    override suspend fun onPreFling(available: Velocity): Velocity {
        if (!layer.dragging) return Velocity.Zero
        layer.release(available.y, closeVelocity)
        return available
    }
}
