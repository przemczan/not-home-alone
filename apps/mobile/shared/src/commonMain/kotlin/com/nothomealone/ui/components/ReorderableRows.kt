package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.zIndex
import com.nothomealone.ui.theme.NhaTheme

/**
 * A short list people put in order, such as a task's steps, in a panel or on the page: each [row] places the handle it
 * is given at its end. While a row is dragged it follows the finger above the others, and passing half a neighbour
 * swaps the two; letting go answers its new place, counted from 0, through [onMove], and a cancelled drag puts it back.
 * The rows may differ in height. A tap on a row must offer Move up and Move down.
 */
@Composable
fun <T> ReorderableRows(
    items: List<T>,
    key: (T) -> Any,
    onMove: (item: T, to: Int) -> Unit,
    row: @Composable (item: T, handle: @Composable () -> Unit) -> Unit,
) {
    var shown by remember(items) { mutableStateOf(items) }
    var dragged by remember { mutableStateOf<Any?>(null) }
    var offset by remember { mutableFloatStateOf(0f) }
    val heights = remember { mutableMapOf<Any, Int>() }
    val currentItems by rememberUpdatedState(items)

    fun drag(
        item: T,
        by: Float,
    ) {
        offset += by
        while (true) {
            val index = shown.indexOf(item)
            val step = if (offset > 0) 1 else -1
            val passed = shown.getOrNull(index + step)?.let { heights[key(it)] } ?: return
            if (offset * step <= passed / 2f) return
            shown = shown.toMutableList().apply { add(index + step, removeAt(index)) }
            offset -= step * passed
        }
    }

    fun endDrag(
        item: T,
        keep: Boolean,
    ) {
        dragged = null
        offset = 0f
        val to = shown.indexOf(item)
        if (!keep) {
            shown = currentItems
        } else if (to != currentItems.indexOf(item)) {
            onMove(item, to)
        }
    }

    val surface = if (LocalDesignSurface.current == DesignSurface.Dock) NhaTheme.colors.popover else NhaTheme.colors.page
    Column {
        shown.forEach { item ->
            key(key(item)) {
                val lifted = dragged == key(item)
                Box(
                    modifier =
                        Modifier
                            .onSizeChanged { heights[key(item)] = it.height }
                            .zIndex(if (lifted) 1f else 0f)
                            .graphicsLayer { translationY = if (lifted) offset else 0f }
                            .background(surface),
                ) {
                    row(item) {
                        DragHandle(
                            onStart = {
                                dragged = key(item)
                                offset = 0f
                            },
                            onDrag = { drag(item, it) },
                            onEnd = { keep -> endDrag(item, keep) },
                        )
                    }
                }
            }
        }
    }
}
