package com.nothomealone.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_snackbar_done
import com.nothomealone.resources.mobile_catalogue_snackbar_saved
import com.nothomealone.resources.mobile_catalogue_snackbar_undo
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.jetbrains.compose.resources.stringResource
import kotlin.coroutines.resume

/** How long a snackbar without an action stays. */
internal const val SNACKBAR_DURATION_MILLIS = 4_000L

/** How long a snackbar with an action stays, so there is time to reach it (docs/mobile-app/decisions/0015). */
internal const val SNACKBAR_WITH_ACTION_DURATION_MILLIS = 6_000L

/** How a snackbar shown with [SnackbarHostState.show] went away. */
enum class SnackbarResult {
    /** Its time ran out, or it was dismissed. */
    Dismissed,

    /** Its action was tapped. */
    ActionPerformed,
}

/** The snackbar a [SnackbarHostState] is showing now; its host draws it. */
@Stable
class SnackbarData internal constructor(
    val message: String,
    val actionLabel: String?,
    private val continuation: CancellableContinuation<SnackbarResult>,
) {
    /** Taps the action: [SnackbarHostState.show] returns [SnackbarResult.ActionPerformed]. */
    fun performAction() {
        if (continuation.isActive) continuation.resume(SnackbarResult.ActionPerformed)
    }

    /** Takes it away: [SnackbarHostState.show] returns [SnackbarResult.Dismissed]. */
    fun dismiss() {
        if (continuation.isActive) continuation.resume(SnackbarResult.Dismissed)
    }
}

/**
 * The queue of a screen's snackbars. [show] waits its turn, so snackbars show one at a time in the
 * order they were asked for, and returns how the snackbar went away.
 */
@Stable
class SnackbarHostState {
    private val mutex = Mutex()

    /** The snackbar showing now, or null. */
    var currentSnackbar: SnackbarData? by mutableStateOf(null)
        private set

    /**
     * Shows [message], with an optional one-word [actionLabel] such as "Undo", once the snackbars before
     * it have gone, for [SNACKBAR_DURATION_MILLIS], or [SNACKBAR_WITH_ACTION_DURATION_MILLIS] with an action.
     */
    suspend fun show(
        message: String,
        actionLabel: String? = null,
    ): SnackbarResult =
        mutex.withLock {
            try {
                suspendCancellableCoroutine { continuation ->
                    currentSnackbar = SnackbarData(message, actionLabel, continuation)
                }
            } finally {
                currentSnackbar = null
            }
        }
}

/** A [SnackbarHostState] kept across recompositions. */
@Composable
fun rememberSnackbarHostState(): SnackbarHostState = remember { SnackbarHostState() }

/**
 * The system bars a snackbar keeps clear of: the navigation bar below and, in landscape, at the sides.
 * Insets an ancestor already consumed, such as above the dock's tabs or in a sheet, count as none.
 */
private val SnackbarInsets: WindowInsets
    @Composable get() =
        WindowInsets.navigationBars
            .union(WindowInsets.displayCutout)
            .only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)

/**
 * Draws the [state]'s current snackbar and times it out. It goes in the screen's scaffold slot above
 * the dock (docs/mobile-app/decisions/0015), the width of the screen: it pads itself 12 dp at the
 * sides and 16 dp below, as on the design, clear of the system's navigation bar ([SnackbarInsets]). It
 * fades and slides in and out, and simply appears and goes under reduced motion. With TalkBack on, the
 * system may ask for a longer time, and it gets it.
 */
@Composable
fun SnackbarHost(
    state: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    val current = state.currentSnackbar
    SnackbarTimeout(state)
    val reducedMotion = NhaTheme.reducedMotion
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .windowInsetsPadding(SnackbarInsets)
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space4),
    ) {
        AnimatedContent(
            targetState = current,
            transitionSpec = { snackbarMotion(reducedMotion) },
            contentAlignment = Alignment.BottomCenter,
        ) { data ->
            if (data != null) {
                Snackbar(
                    message = data.message,
                    actionLabel = data.actionLabel,
                    onAction = data::performAction,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Dismisses the [state]'s current snackbar once its time is up; TalkBack may ask for a longer one. */
@Composable
internal fun SnackbarTimeout(state: SnackbarHostState) {
    val current = state.currentSnackbar
    val accessibilityManager = LocalAccessibilityManager.current
    LaunchedEffect(current) {
        if (current == null) return@LaunchedEffect
        val hasAction = current.actionLabel != null
        val duration = if (hasAction) SNACKBAR_WITH_ACTION_DURATION_MILLIS else SNACKBAR_DURATION_MILLIS
        val recommended =
            accessibilityManager?.calculateRecommendedTimeoutMillis(
                originalTimeoutMillis = duration,
                containsIcons = false,
                containsText = true,
                containsControls = hasAction,
            ) ?: duration
        delay(recommended)
        current.dismiss()
    }
}

/**
 * How what floats above the bottom of a screen comes and goes: it fades and slides, or simply changes
 * under reduced motion. No size animation: the host grows at once, and the content fades and slides in it.
 */
internal fun snackbarMotion(reducedMotion: Boolean): ContentTransform {
    val transform =
        if (reducedMotion) {
            EnterTransition.None togetherWith ExitTransition.None
        } else {
            val enter =
                fadeIn(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) +
                    slideInVertically(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut)) { it / 2 }
            val exit =
                fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn)) +
                    slideOutVertically(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn)) { it / 2 }
            enter togetherWith exit
        }
    return ContentTransform(transform.targetContentEnter, transform.initialContentExit, sizeTransform = null)
}

/**
 * A short confirmation on Foundation, such as "“Take the bins out” is done." with Undo: the 14 sp
 * [message] wraps, on the inverse surface, with an optional one-word action ([actionLabel] and
 * [onAction]) at the end, 48 dp square at least. It is a polite live region, so TalkBack reads it
 * when it appears, and the action stays reachable on its own. Show it through a [SnackbarHost].
 *
 * It is never for an error that needs reading: those go in a [PanelError] or the status line
 * (docs/mobile-app/decisions/0015 and 0017). An error that can be retried with one word may use it.
 */
@Composable
fun Snackbar(
    message: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: () -> Unit = {},
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Row(
        modifier =
            modifier
                .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }
                .heightIn(min = NhaSpacing.space12)
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .background(colors.inverse, shape)
                .padding(start = NhaSpacing.space4, top = NhaSpacing.space1, end = NhaSpacing.space1, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = message,
            style = NhaTheme.typography.bodySm,
            color = colors.inverseForeground,
            modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space2),
        )
        if (actionLabel != null) {
            SnackbarAction(label = actionLabel, onClick = onAction)
        }
    }
}

@Composable
internal fun SnackbarAction(
    label: String,
    onClick: () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val shape = RoundedCornerShape(NhaRadius.md)
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3),
        modifier = Modifier.minimumTouchTarget().nhaFocusRing(interactionSource, shape).clip(shape),
    ) {
        Text(
            text = label,
            style = NhaTheme.typography.label.copy(fontWeight = NhaFontWeight.weightSemibold, textDecoration = TextDecoration.Underline),
            color = NhaTheme.colors.inverseForeground,
        )
    }
}

/** A snackbar with Undo as on the design's component board, and one without an action. */
@Composable
internal fun SnackbarSamples() {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        Snackbar(
            message = stringResource(Res.string.mobile_catalogue_snackbar_done),
            actionLabel = stringResource(Res.string.mobile_catalogue_snackbar_undo),
            onAction = {},
            modifier = Modifier.fillMaxWidth(),
        )
        Snackbar(message = stringResource(Res.string.mobile_catalogue_snackbar_saved), modifier = Modifier.fillMaxWidth())
    }
}

@Preview
@Composable
private fun SnackbarPreview() {
    ComponentPreview { SnackbarSamples() }
}
