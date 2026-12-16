package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.LocalReducedMotion
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class SkeletonTest {
    @Test
    fun theShimmerSweepsAcrossTheBlock() =
        runComposeUiTest {
            showSkeleton(reducedMotion = false)

            assertTrue(changesOverTime(), "The skeleton looked the same 400 ms later: the shimmer isn't moving")
        }

    @Test
    fun underReducedMotionItStaysStill() =
        runComposeUiTest {
            showSkeleton(reducedMotion = true)

            assertFalse(changesOverTime(), "The skeleton changed under reduced motion")
        }

    @Test
    fun theGroupIsReadAsLoading() =
        runComposeUiTest {
            setContent { NhaTheme { SkeletonGroup { Skeleton(Modifier.size(200.dp, 14.dp)) } } }

            onNode(hasContentDescription("Loading")).assertExists()
        }

    private fun ComposeUiTest.showSkeleton(reducedMotion: Boolean) {
        // The test's clock runs only when told, so infinite animations run as they would on a phone.
        mainClock.autoAdvance = false
        setContent {
            NhaTheme(ThemeMode.Light) {
                CompositionLocalProvider(LocalReducedMotion provides reducedMotion) {
                    Box(modifier = Modifier.testTag(TAG)) { Skeleton(Modifier.size(200.dp, 14.dp)) }
                }
            }
        }
        mainClock.advanceTimeBy(STEP)
    }

    private fun ComposeUiTest.changesOverTime(): Boolean {
        val before = onNodeWithTag(TAG).captureToImage().toPixelMap()
        mainClock.advanceTimeBy(STEP)
        val after = onNodeWithTag(TAG).captureToImage().toPixelMap()
        return before.buffer.toList() != after.buffer.toList()
    }

    private companion object {
        const val TAG = "skeleton"
        const val STEP = 400L
    }
}
