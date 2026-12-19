package com.nothomealone.ui.components

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_ellipsis
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class BottomBarTest {
    @Test
    fun tabsAreSelectableTabsThatSwitch() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    var selected by remember { mutableStateOf("Today") }
                    BottomBar(windowInsets = noInsets) {
                        listOf("Today" to Res.drawable.ic_house, "Calendar" to Res.drawable.ic_calendar).forEach { (label, icon) ->
                            BottomBarTab(selected = selected == label, onClick = { selected = label }, icon = icon, label = label)
                        }
                    }
                }
            }
            val today = onNode(hasText("Today") and hasRole(Role.Tab))
            val calendar = onNode(hasText("Calendar") and hasRole(Role.Tab))

            today.assertIsSelected()
            calendar.assertIsNotSelected().performClick()
            calendar.assertIsSelected()
            today.assertIsNotSelected()
        }

    @Test
    fun clickingATabCallsOnClick() =
        runComposeUiTest {
            var clicks = 0
            setContent {
                NhaTheme {
                    BottomBar(windowInsets = noInsets) {
                        BottomBarTab(selected = false, onClick = { clicks++ }, icon = Res.drawable.ic_calendar, label = "Calendar")
                    }
                }
            }

            onNode(hasText("Calendar") and hasRole(Role.Tab)).performClick()
            assertEquals(1, clicks)
        }

    @Test
    fun theBadgeIsReadWithTheTab() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    BottomBar(windowInsets = noInsets) {
                        BottomBarTab(false, {}, Res.drawable.ic_shopping_cart, "Shopping", badge = { Count(count = 3) })
                        BottomBarTab(
                            false,
                            {},
                            Res.drawable.ic_message_circle,
                            "Chat",
                            badge = { Dot(Modifier.semantics { contentDescription = "New messages" }) },
                        )
                    }
                }
            }

            onNode(hasText("Shopping") and hasContentDescription("3") and hasRole(Role.Tab)).assertExists()
            onNode(hasText("Chat") and hasContentDescription("New messages") and hasRole(Role.Tab)).assertExists()
        }

    @Test
    fun aTabHasAMinimumTouchTarget() =
        runComposeUiTest {
            setContent { NhaTheme { Bar() } }

            onNode(hasText("Today") and hasRole(Role.Tab)).assertMinimumTouchTarget()
            onNode(hasText("Shopping") and hasRole(Role.Tab)).assertMinimumTouchTarget()
        }

    @Test
    fun theBarIs64DpAndGrowsWithTheFontScaleKeepingLabelsOnOneLine() =
        runComposeUiTest {
            var fontScale by mutableStateOf(1f)
            setContent { WithFontScale(fontScale) { NhaTheme { Bar() } } }

            onNodeWithTag(BAR).assertHeightIsEqualTo(NhaSpacing.bottomBarHeight)
            val oneLine = onNodeWithText("Shopping", useUnmergedTree = true).getUnclippedBoundsInRoot().height
            fontScale = 2f
            waitForIdle()
            val height = onNodeWithTag(BAR).getUnclippedBoundsInRoot().height
            assertTrue(height > NhaSpacing.bottomBarHeight, "At 200% the bar is $height, not taller than ${NhaSpacing.bottomBarHeight}")
            // 200% text is twice as tall on one line, and would be four times as tall on two.
            val label = onNodeWithText("Shopping", useUnmergedTree = true).getUnclippedBoundsInRoot().height
            assertTrue(label < oneLine * 3, "At 200% the label is $label high, more than one line of ${oneLine * 2}")
        }

    @Test
    fun atTwoHundredPercentEveryLabelIsOneSizeOnOneLine() =
        runComposeUiTest {
            var fontScale by mutableStateOf(1f)
            setContent {
                WithFontScale(fontScale) {
                    NhaTheme {
                        BottomBar(modifier = Modifier.width(phoneWidth), windowInsets = noInsets) {
                            fiveTabs.forEach { (label, icon) ->
                                BottomBarTab(selected = label == "Today", onClick = {}, icon = icon, label = label)
                            }
                        }
                    }
                }
            }
            val oneLine = onNodeWithText("Shopping", useUnmergedTree = true).getUnclippedBoundsInRoot().height
            fontScale = 2f
            waitForIdle()

            val tabWidth = phoneWidth / fiveTabs.size
            val labels = fiveTabs.map { (label, _) -> label to onNodeWithText(label, useUnmergedTree = true).getUnclippedBoundsInRoot() }
            val heights = labels.map { (_, bounds) -> bounds.height }.distinct()
            assertEquals(1, heights.size, "At 200% the labels are of different heights: $labels")
            val height = heights.single()
            // Never under the 100% size, and shrunk below 200%, where two lines would be at least twice the 100% line.
            assertTrue(height >= oneLine && height < oneLine * 2, "At 200% the labels are $height high, against $oneLine at 100%")
            labels.forEach { (label, bounds) ->
                assertTrue(bounds.width <= tabWidth, "At 200% \"$label\" is ${bounds.width} wide, wider than its $tabWidth tab")
            }
        }

    @Test
    fun theLabelSizeDoesNotChangeWithTheSelectedTab() =
        runComposeUiTest {
            var selectedLabel by mutableStateOf("Today")
            setContent {
                WithFontScale(2f) {
                    NhaTheme {
                        BottomBar(modifier = Modifier.width(phoneWidth), windowInsets = noInsets) {
                            fiveTabs.forEach { (label, icon) ->
                                BottomBarTab(selected = label == selectedLabel, onClick = {}, icon = icon, label = label)
                            }
                        }
                    }
                }
            }

            fun labelHeights() =
                fiveTabs.map { (label, _) -> onNodeWithText(label, useUnmergedTree = true).getUnclippedBoundsInRoot().height }

            val heights =
                fiveTabs.map { (label, _) ->
                    selectedLabel = label
                    waitForIdle()
                    labelHeights()
                }

            heights.forEach { assertEquals(heights.first(), it, "The labels' heights change with the selected tab: $heights") }
        }

    @Test
    fun itPadsTheNavigationBarInset() =
        runComposeUiTest {
            setContent { NhaTheme { Bar(WindowInsets(bottom = NhaSpacing.space6)) } }

            onNodeWithTag(BAR).assertHeightIsEqualTo(NhaSpacing.bottomBarHeight + NhaSpacing.space6)
        }

    @Composable
    private fun Bar(windowInsets: WindowInsets = noInsets) {
        BottomBar(modifier = Modifier.testTag(BAR), windowInsets = windowInsets) {
            BottomBarTab(selected = true, onClick = {}, icon = Res.drawable.ic_house, label = "Today")
            BottomBarTab(selected = false, onClick = {}, icon = Res.drawable.ic_shopping_cart, label = "Shopping")
            BottomBarTab(selected = false, onClick = {}, icon = Res.drawable.ic_calendar, label = "Calendar")
        }
    }

    private companion object {
        const val BAR = "bar"
        val noInsets = WindowInsets(0.dp)

        // A narrow phone, where five tabs can't fit their labels at 200%.
        val phoneWidth = 360.dp
        val fiveTabs =
            listOf(
                "Today" to Res.drawable.ic_house,
                "Shopping" to Res.drawable.ic_shopping_cart,
                "Calendar" to Res.drawable.ic_calendar,
                "Chat" to Res.drawable.ic_message_circle,
                "More" to Res.drawable.ic_ellipsis,
            )
    }
}
