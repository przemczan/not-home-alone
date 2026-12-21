package com.nothomealone.location.ui

import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.ui.components.BottomSheetSurface
import com.nothomealone.ui.theme.NhaRadius

/**
 * The family map with a sheet of a fixed height over its lower [sheetFraction], as a member's history (design 1.4 on a
 * phone) and the place form have it; Location's map sheet moves between stops instead (`PersistentBottomSheet`). The map
 * stops just under the sheet's rounded top, so what the camera frames, every marker and the path, stays in view above
 * it; [overMap] draws over the map, such as the history's day picker.
 */
@Composable
fun MapWithSheet(
    sheetFraction: Float,
    map: @Composable (Modifier) -> Unit,
    modifier: Modifier = Modifier,
    sheetModifier: Modifier = Modifier,
    overMap: @Composable BoxScope.() -> Unit = {},
    sheet: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val sheetHeight = maxHeight * sheetFraction
        map(Modifier.fillMaxWidth().height(maxHeight - sheetHeight + NhaRadius.xl))
        overMap()
        BottomSheetSurface(
            title = null,
            onClose = null,
            fullHeight = true,
            scrollContent = false,
            modifier = sheetModifier.align(Alignment.BottomCenter).height(sheetHeight),
            content = sheet,
        )
    }
}
