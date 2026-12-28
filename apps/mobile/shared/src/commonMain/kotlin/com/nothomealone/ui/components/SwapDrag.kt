package com.nothomealone.ui.components

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.requireLayoutCoordinates
import androidx.compose.ui.platform.InspectorInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Constraints
import com.nothomealone.ui.theme.NhaSpacing
import kotlin.math.roundToInt

/** What lifts a tile. */
enum class SwapLift {
    /** Holding it: the shortcut to an edit mode. */
    OnHold,

    /** Moving it, in an edit mode. A tile that scrolls lifts after a hold, so a swipe over it still scrolls. */
    OnMove,

    /** Nothing, as while the change is being saved. */
    Never,
}

/**
 * How the tiles of a panel and its dock are swapped by dragging (docs/mobile-app/ui-guidelines.md, section 3), as
 * [DockPanel.swap]. Each tile is a [swapCell] with a key of the caller's own. A tile dropped on one it [canSwap] with
 * is an [onSwap]; dropped anywhere else it goes back.
 */
class SwapTiles(
    /** Kept while one panel turns into the next, so a tile held in the first can be dragged on in the second. */
    val state: SwapDragState,
    val lift: SwapLift,
    val canSwap: (lifted: String, other: String) -> Boolean,
    val onLift: (key: String) -> Unit,
    val onSwap: (lifted: String, other: String) -> Unit,
    /** Where the tiles scroll when there is no room for them: at its edges they scroll by themselves under a lifted one. */
    val scroll: ScrollState? = null,
    /** What the lifted tile shows above the finger. */
    val face: @Composable (key: String) -> SwapFace?,
)

/** Which tile is lifted now and which one it is over, for the tiles to show it. */
@Stable
class SwapDragState {
    /** The lifted tile's key, or null while none is. */
    var lifted: String? by mutableStateOf(null)
        private set

    /** The key of the tile that the lifted one swaps with if it is let go of now. */
    var over: String? by mutableStateOf(null)
        private set

    /** Where the finger is, in the area's own pixels. */
    internal var finger by mutableStateOf(Offset.Zero)
        private set

    /** Where the finger took the tile, in the window: the tiles may move under it as a hold starts the edit mode. */
    private var takenAt = Offset.Zero

    /** How far from there the finger still counts as not moved. */
    private var stillWithin = 0f

    internal val cells = mutableListOf<SwapCellNode>()

    /** The area the finger moves in, which every place is measured in. */
    internal var area: LayoutCoordinates? = null

    internal fun cellAt(position: Offset): SwapCellNode? = cells.firstOrNull { it.key != null && position in it.bounds() }

    /** Lifts the tile the finger went [down] on; it is over none until the finger is further than [touchSlop] from there. */
    internal fun lift(
        key: String,
        down: Offset,
        touchSlop: Float,
    ) {
        lifted = key
        over = null
        finger = down
        takenAt = inWindow(down)
        stillWithin = touchSlop
    }

    internal fun moveTo(
        position: Offset,
        canSwap: (String, String) -> Boolean,
    ) {
        val key = lifted ?: return
        finger = position
        val moved = (inWindow(position) - takenAt).getDistance() > stillWithin
        over = if (moved) targetAt(position)?.takeIf { canSwap(key, it) } else null
    }

    private fun inWindow(position: Offset): Offset = area?.takeIf { it.isAttached }?.localToWindow(position) ?: position

    /** Lets go of the tile, and answers the one it was over. */
    internal fun drop(): String? = over.also { putBack() }

    internal fun putBack() {
        lifted = null
        over = null
    }

    /** The top of the strip, or null while there is none. */
    internal fun stripTop(): Float? = cells.firstOrNull { it.key == null }?.bounds()?.top

    /** In the strip and all that is under its top, the column alone says which cell it is: the finger covers the cell. */
    private fun targetAt(position: Offset): String? {
        val inStrip = stripTop()?.let { position.y >= it } ?: return cellAt(position)?.key
        return cells
            .filter { it.key != null && it.inStrip == inStrip }
            .firstOrNull {
                val bounds = it.bounds()
                if (inStrip) position.x >= bounds.left && position.x < bounds.right else position in bounds
            }?.key
    }

    /** What shows of the cell, in the area's pixels: none of one that is scrolled away. */
    private fun SwapCellNode.bounds(): Rect {
        val area = area?.takeIf { it.isAttached } ?: return Rect.Zero
        val cell = requireLayoutCoordinates()
        return if (cell.isAttached) area.localBoundingBoxOf(cell, clipBounds = true) else Rect.Zero
    }
}

/** Makes this the tile called [key] in the drags of [state]; one [inStrip] stands in the [swapStrip]. */
fun Modifier.swapCell(
    state: SwapDragState,
    key: String,
    inStrip: Boolean = false,
): Modifier = this then SwapCellElement(state, key, inStrip)

/**
 * The top of the strip along the screen's foot, such as the dock's own row over its tabs: from here down only the tiles
 * in the strip are dropped on, so a lifted tile has to reach no more than the right column.
 */
fun Modifier.swapStrip(state: SwapDragState): Modifier = this then SwapCellElement(state, key = null, inStrip = true)

private data class SwapCellElement(
    private val state: SwapDragState,
    private val key: String?,
    private val inStrip: Boolean,
) : ModifierNodeElement<SwapCellNode>() {
    override fun create() = SwapCellNode(state, key, inStrip)

    override fun update(node: SwapCellNode) = node.update(state, key, inStrip)

    override fun InspectorInfo.inspectableProperties() {
        name = "swapCell"
        properties["key"] = key
        properties["inStrip"] = inStrip
    }
}

/** A tile that can be lifted and dropped on, or with no [key] the strip's top. It is known only while it is on the screen. */
internal class SwapCellNode(
    private var state: SwapDragState,
    var key: String?,
    var inStrip: Boolean,
) : Modifier.Node() {
    fun update(
        state: SwapDragState,
        key: String?,
        inStrip: Boolean,
    ) {
        this.state.cells -= this
        this.state = state
        this.key = key
        this.inStrip = inStrip
        state.cells += this
    }

    override fun onAttach() {
        state.cells += this
    }

    override fun onDetach() {
        state.cells -= this
    }
}

/**
 * The area the tiles are dragged in. It watches the finger before what is in it does, and takes it over once a tile is
 * lifted, so nothing under it scrolls, closes or is tapped, and the drag goes on when the tile itself is replaced.
 */
@Composable
internal fun Modifier.swapArea(tiles: SwapTiles): Modifier {
    val haptics = LocalHapticFeedback.current
    val current by rememberUpdatedState(tiles)
    val state = tiles.state
    AutoScroll(tiles)
    return onPlaced { state.area = it }.pointerInput(state) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            val cell = state.cellAt(down.position) ?: return@awaitEachGesture
            val key = cell.key ?: return@awaitEachGesture
            val liftedAt =
                when (current.lift) {
                    SwapLift.Never -> null
                    SwapLift.OnHold -> awaitHold(down)
                    SwapLift.OnMove -> if (!cell.inStrip && current.scroll.canScroll) awaitHold(down) else awaitMove(down)
                }
            if (liftedAt == null) return@awaitEachGesture
            haptics.dragFeedback()
            state.lift(key, down.position, viewConfiguration.touchSlop)
            try {
                current.onLift(key)
                // The move that lifted it may have reached another tile already.
                state.moveTo(liftedAt, current.canSwap)
                val letGo = followFinger(down.id) { state.moveTo(it, current.canSwap) }
                val other = if (letGo) state.drop() else null
                if (other != null) {
                    haptics.dragFeedback()
                    current.onSwap(key, other)
                }
            } finally {
                state.putBack()
            }
        }
    }
}

private val ScrollState?.canScroll: Boolean get() = this != null && maxValue > 0

/** Where the finger that went [down] stayed for a hold; null when it moves, as to scroll, or lets go first. */
private suspend fun AwaitPointerEventScope.awaitHold(down: PointerInputChange): Offset? {
    val stayed =
        withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
            awaitMove(down)
            false
        } ?: true
    return down.position.takeIf { stayed }
}

/** Where the finger that went [down] is once it moves; null when it lets go first. */
private suspend fun AwaitPointerEventScope.awaitMove(down: PointerInputChange): Offset? {
    while (true) {
        val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: return null
        if (!change.pressed) return null
        if ((change.position - down.position).getDistance() > viewConfiguration.touchSlop) {
            change.consume()
            return change.position
        }
    }
}

/** Takes every touch until the [finger] lets go, and answers whether it did, rather than the system taking the touch away. */
private suspend fun AwaitPointerEventScope.followFinger(
    finger: PointerId,
    onMove: (Offset) -> Unit,
): Boolean {
    while (true) {
        val changes = awaitPointerEvent(PointerEventPass.Initial).changes
        val change = changes.firstOrNull { it.id == finger } ?: return false
        val takenAway = change.isConsumed
        changes.forEach { it.consume() }
        if (takenAway) return false
        onMove(change.position)
        if (!change.pressed) return true
    }
}

/** Scrolls the tiles while a lifted one is near the area's top, or near the strip, until there is no more to scroll. */
@Composable
private fun AutoScroll(tiles: SwapTiles) {
    val state = tiles.state
    val current by rememberUpdatedState(tiles)
    val density = LocalDensity.current
    val edge = with(density) { ScrollEdge.toPx() }
    val speed = with(density) { ScrollSpeed.toPx() }
    val direction by remember(state, edge) { derivedStateOf { state.scrollDirection(current.scroll, edge) } }
    LaunchedEffect(state, direction, speed) {
        if (direction == 0) return@LaunchedEffect
        var last = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            current.scroll?.scrollBy(direction * speed * (now - last) / NANOS_PER_SECOND)
            last = now
            // Another tile is under the finger now.
            state.moveTo(state.finger, current.canSwap)
        }
    }
}

/** Which way the lifted tile makes the tiles scroll: 1 down, -1 up, 0 not at all. */
private fun SwapDragState.scrollDirection(
    scroll: ScrollState?,
    edge: Float,
): Int {
    if (lifted == null || scroll == null) return 0
    val y = finger.y
    val bottom = stripTop() ?: return 0
    return when {
        y < edge && scroll.canScrollBackward -> -1
        y >= bottom - edge && y < bottom && scroll.canScrollForward -> 1
        else -> 0
    }
}

/** The lifted tile, above the finger and over everything in the area, whose foot and sides don't cut it off. */
@Composable
internal fun BoxScope.LiftedTile(tiles: SwapTiles) {
    val state = tiles.state
    val face = state.lifted?.let { tiles.face(it) } ?: return
    Box(
        modifier =
            Modifier
                .matchParentSize()
                .layout { measurable, constraints ->
                    val tile = measurable.measure(Constraints())
                    layout(constraints.maxWidth, constraints.maxHeight) {
                        val finger = state.finger
                        tile.place(
                            x = finger.x.roundToInt() - tile.width / 2,
                            y = finger.y.roundToInt() - tile.height - NhaSpacing.space2Point5.roundToPx(),
                        )
                    }
                }.clearAndSetSemantics {},
    ) {
        LiftedSwapFace(face)
    }
}

/** How close to an edge a lifted tile makes the tiles scroll, and how far they go in a second. */
private val ScrollEdge = NhaSpacing.space12
private val ScrollSpeed = NhaSpacing.space24 * 5
private const val NANOS_PER_SECOND = 1_000_000_000f
