package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.TextUnit

/** The height of one line, as the type scale gives it in ems. */
internal val TextStyle.line: TextUnit get() = fontSize * lineHeight.value

/** A small [mark] before words in this [style], in the middle of their first line also when they take more. */
@Composable
internal fun FirstLineMark(
    style: TextStyle,
    mark: @Composable () -> Unit,
) {
    val height = with(LocalDensity.current) { style.line.toDp() }
    Box(modifier = Modifier.height(height), contentAlignment = Alignment.Center) { mark() }
}
