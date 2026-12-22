package com.nothomealone.location.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.min
import kotlin.time.Duration.Companion.milliseconds

/** What a map shows: the spot in the middle of its free part, and how far it is zoomed in. */
data class MapView(
    val centre: LatLng,
    val zoom: Double,
)

/**
 * Keeps what the map showed in the part still free as the panel over it changes (docs/mobile-app/ui-guidelines.md,
 * section 5). It works from the view somebody chose, by hand or by what they asked to see, so a panel that opens and
 * folds again leaves the map where it was.
 */
@Stable
class ShownPart {
    /** Held while the camera moves by itself, so one move never starts from the middle of another. */
    val moving = Mutex()

    private var free: DpSize? = null
    private var chosen: Pair<MapView, DpSize>? = null
    private var moved: MapView? = null

    /**
     * The view that keeps what [now] shows as the free part becomes [next]; null when the map can stay as it is, as
     * while it shows nothing anybody chose yet and [now] is null.
     */
    fun refit(
        now: MapView?,
        next: DpSize,
    ): MapView? {
        val before = free
        free = next
        if (now == null || before == null || before == next) return null
        val (view, room) =
            chosen?.takeIf { moved?.isNear(now) == true }
                ?: (now to before).also { chosen = it }
        val share = min(next.width / room.width, next.height / room.height)
        // More room than the view was chosen in only shows more around it.
        val fitted = view.copy(zoom = view.zoom + min(0.0, ln(share.toDouble()) / ln(2.0)))
        moved = fitted
        return fitted.takeUnless { it.isNear(now) }
    }

    /** The panel changed again before the map got to the view [refit] gave, and left it [at]: nobody chose that one. */
    fun cutShort(at: MapView?) {
        moved = at
    }
}

/** The same view but for the rounding of the map's engine. */
private fun MapView.isNear(other: MapView): Boolean =
    abs(zoom - other.zoom) < NEAR_ZOOM &&
        abs(centre.latitude - other.centre.latitude) < NEAR_DEGREES &&
        abs(centre.longitude - other.centre.longitude) < NEAR_DEGREES

/**
 * Moves a renderer's camera by [shown] once the part of a map of [size] that [covered] leaves free settled: [view] reads
 * where the camera is, null before it shows anything anybody chose, and [move] eases it there.
 */
@Composable
fun KeepShown(
    shown: ShownPart,
    size: DpSize,
    covered: PaddingValues,
    view: () -> MapView?,
    move: suspend (MapView) -> Unit,
) {
    val direction = LocalLayoutDirection.current
    val free =
        DpSize(
            size.width - covered.calculateStartPadding(direction) - covered.calculateEndPadding(direction),
            size.height - covered.calculateTopPadding() - covered.calculateBottomPadding(),
        )
    val latestView by rememberUpdatedState(view)
    val latestMove by rememberUpdatedState(move)
    LaunchedEffect(shown, free) {
        if (free.width <= 0.dp || free.height <= 0.dp) return@LaunchedEffect
        // A panel on its way changes the free part in every frame.
        delay(SETTLED_AFTER)
        shown.moving.withLock {
            val refitted = shown.refit(latestView(), free) ?: return@withLock
            try {
                latestMove(refitted)
            } catch (cancelled: CancellationException) {
                // Still active, it was a hand on the map that stopped the move, and that view is chosen.
                if (!currentCoroutineContext().isActive) shown.cutShort(latestView())
                throw cancelled
            }
        }
    }
}

private const val NEAR_ZOOM = 0.01
private const val NEAR_DEGREES = 0.00001
private val SETTLED_AFTER = 50.milliseconds
