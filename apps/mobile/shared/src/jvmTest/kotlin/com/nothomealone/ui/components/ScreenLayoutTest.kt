package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class ScreenLayoutTest {
    @Test
    fun aMapNeverShowsThroughTheStatusLine() = assertSolidDownToTheStatusLine(fontScale = 1f)

    @Test
    fun aMapNeverShowsThroughAStatusOfTwoLines() = assertSolidDownToTheStatusLine(fontScale = 2f)

    private fun assertSolidDownToTheStatusLine(fontScale: Float) =
        runDesktopComposeUiTest(width = 360, height = 780) {
            var page = Color.Unspecified
            setContent {
                NhaTheme {
                    page = NhaTheme.colors.page
                    WithFontScale(fontScale) {
                        ScreenLayout(
                            title = "Location",
                            status = ScreenStatus(STATUS, StatusDot.Live),
                            fullScreen = true,
                            dock = {},
                        ) { Box(Modifier.fillMaxSize().background(MAP)) }
                    }
                }
            }
            val statusEnd = with(density) { onNodeWithText(STATUS).getUnclippedBoundsInRoot().bottom.roundToPx() }

            val pixels = onRoot().captureToImage().toPixelMap()
            val edge = (0 until pixels.height).map { y -> pixels[0, y] }
            assertEquals(setOf(page), edge.take(statusEnd).toSet())
            assertEquals(MAP, edge.last())
        }

    private companion object {
        const val STATUS = "You're sharing with 3 people"
        val MAP = Color.Red
    }
}
