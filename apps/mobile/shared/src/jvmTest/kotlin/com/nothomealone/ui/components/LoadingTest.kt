package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaScreenMotion
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals

@OptIn(ExperimentalTestApi::class)
class LoadingTest {
    @Test
    fun theSpinnerShowsInTheMiddleOnlyOnceLoadingTakesAMoment() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            setContent {
                NhaTheme { ScreenLoading(PaddingValues(bottom = 100.dp), Modifier.size(360.dp, 500.dp)) }
            }
            val spinner = onNodeWithContentDescription("Loading")

            mainClock.advanceTimeBy(NhaScreenMotion.delayLoading - 50L)
            spinner.assertDoesNotExist()

            mainClock.advanceTimeBy(100)
            spinner.assertIsDisplayed()
            val bounds = spinner.getBoundsInRoot()
            assertEquals(180.dp to 200.dp, (bounds.left + bounds.right) / 2 to (bounds.top + bounds.bottom) / 2)
        }

    @Test
    fun onlyWhatTookTheSpinnersPlaceFadesIn() =
        runComposeUiTest {
            var loading by mutableStateOf(true)
            mainClock.autoAdvance = false
            setContent {
                NhaTheme {
                    val entrance = rememberLoadedEntrance()
                    CompositionLocalProvider(LocalLoadedEntrance provides entrance) {
                        Column(with(entrance) { Modifier.testTag("panel").background(Color.White).fadesIn() }) {
                            Box(Modifier.size(PART).background(Color.Black))
                            if (loading) PartLoading(Modifier.width(PART)) else Box(Modifier.size(PART).background(Color.Black))
                        }
                    }
                }
            }
            mainClock.advanceTimeBy(NhaScreenMotion.delayLoading * 2L)

            loading = false
            mainClock.advanceTimeBy(NhaDuration.durationBase / 4L)

            val pixels = onNodeWithTag("panel").captureToImage().toPixelMap()
            assertEquals(Color.Black, pixels[pixels.width / 2, pixels.height / 4])
            assertNotEquals(Color.Black, pixels[pixels.width / 2, pixels.height * 3 / 4])
        }

    private companion object {
        val PART = 100.dp
    }
}
