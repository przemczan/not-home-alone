package com.nothomealone.ui.components

import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_grip_vertical
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * The handle at the end of a row people put in order (docs/mobile-app/ui-guidelines.md, section 3): a drag up or
 * down moves the row by [onDrag]'s pixels, and [onEnd] says whether to keep the place it was let go at. Screen
 * readers skip it: tapping the row must offer Move up and Move down.
 */
@Composable
fun DragHandle(
    onStart: () -> Unit,
    onDrag: (pixels: Float) -> Unit,
    onEnd: (keep: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptics = LocalHapticFeedback.current
    val start by rememberUpdatedState(onStart)
    val move by rememberUpdatedState(onDrag)
    val end by rememberUpdatedState(onEnd)
    Box(
        modifier =
            modifier
                // Its icon ends where the other rows' values do; the touch area reaches past it.
                .offset(x = NhaSpacing.space3)
                .size(MinimumTouchTarget)
                .pointerInput(Unit) {
                    detectVerticalDragGestures(
                        onDragStart = {
                            haptics.dragFeedback()
                            start()
                        },
                        onVerticalDrag = { change, amount ->
                            change.consume()
                            move(amount)
                        },
                        onDragEnd = { end(true) },
                        onDragCancel = { end(false) },
                    )
                },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_grip_vertical, contentDescription = null, tint = NhaTheme.colors.subtleForeground)
    }
}

/** The short vibration of everything that is dragged: as it lifts, and as a tile swaps. */
internal fun HapticFeedback.dragFeedback() = performHapticFeedback(HapticFeedbackType.LongPress)
