package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performCustomAccessibilityActionWithLabel
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class PullToRefreshTest {
    @Test
    fun aLongPullAtTheTopRefreshesOnce() =
        runComposeUiTest {
            var refreshes = 0
            showList(refreshing = false) { refreshes++ }

            onNodeWithTag(LIST).performTouchInput { swipeDown(startY = top, endY = top + 400.dp.toPx()) }
            waitForIdle()

            assertEquals(1, refreshes)
        }

    @Test
    fun aShortPullSpringsBackWithoutRefreshing() =
        runComposeUiTest {
            var refreshes = 0
            showList(refreshing = false) { refreshes++ }

            onNodeWithTag(LIST).performTouchInput { swipeDown(startY = top, endY = top + 80.dp.toPx()) }
            waitForIdle()

            assertEquals(0, refreshes)
        }

    @Test
    fun theRefreshActionRefreshesWithoutTheGesture() =
        runComposeUiTest {
            var refreshes = 0
            showList(refreshing = false) { refreshes++ }

            onNodeWithTag(CONTAINER).performCustomAccessibilityActionWithLabel("Refresh")

            assertEquals(1, refreshes)
        }

    @Test
    fun whileRefreshingItSaysSoPolitely() =
        runComposeUiTest {
            showList(refreshing = true) {}

            onNode(
                hasContentDescription("Refreshing") and
                    SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite),
            ).assertExists()
        }

    private fun ComposeUiTest.showList(
        refreshing: Boolean,
        onRefresh: () -> Unit,
    ) {
        setContent {
            NhaTheme {
                Box(modifier = Modifier.size(360.dp, 640.dp)) {
                    PullToRefresh(refreshing = refreshing, onRefresh = onRefresh, modifier = Modifier.fillMaxSize().testTag(CONTAINER)) {
                        LazyColumn(modifier = Modifier.fillMaxSize().testTag(LIST)) {
                            items(30) { Text(text = "Row $it", modifier = Modifier.size(360.dp, 56.dp)) }
                        }
                    }
                }
            }
        }
    }

    private companion object {
        const val CONTAINER = "pull-to-refresh"
        const val LIST = "list"
    }
}
