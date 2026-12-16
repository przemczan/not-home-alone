package com.nothomealone.ui.components

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class TopBarTest {
    @Test
    fun theTitleIsAHeading() =
        runComposeUiTest {
            setContent { NhaTheme { TopBar(title = "Shopping", subtitle = "Shared with the family", windowInsets = noInsets) } }

            onNode(hasText("Shopping") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertExists()
            onNode(hasText("Shared with the family") and SemanticsMatcher.keyNotDefined(SemanticsProperties.Heading)).assertExists()
        }

    @Test
    fun theBackButtonIsALabelledButtonThatGoesBack() =
        runComposeUiTest {
            var backs = 0
            setContent {
                NhaTheme {
                    TopBar(
                        title = "Weekly shop",
                        navigation = { TopBarBackButton(onClick = { backs++ }) },
                        windowInsets = noInsets,
                    )
                }
            }
            val back = onNode(hasContentDescription("Back") and hasRole(Role.Button))

            back.assertMinimumTouchTarget().performClick()
            assertEquals(1, backs)
        }

    @Test
    fun theBarIs56DpAndGrowsWithTheFontScale() =
        runComposeUiTest {
            var fontScale by mutableStateOf(1f)
            setContent {
                WithFontScale(
                    fontScale,
                ) { NhaTheme { TopBar(title = "Calendar", Modifier.testTag(BAR), windowInsets = noInsets) } }
            }

            onNodeWithTag(BAR).assertHeightIsEqualTo(NhaSpacing.topbarHeight)
            fontScale = 2f
            waitForIdle()
            val height = onNodeWithTag(BAR).getUnclippedBoundsInRoot().height
            assertTrue(height > NhaSpacing.topbarHeight, "At 200% the bar is $height, not taller than ${NhaSpacing.topbarHeight}")
        }

    @Test
    fun itPadsTheStatusBarInset() =
        runComposeUiTest {
            setContent {
                NhaTheme { TopBar(title = "Calendar", Modifier.testTag(BAR), windowInsets = WindowInsets(top = NhaSpacing.space6)) }
            }

            onNodeWithTag(BAR).assertHeightIsEqualTo(NhaSpacing.topbarHeight + NhaSpacing.space6)
        }

    private companion object {
        const val BAR = "bar"
        val noInsets = WindowInsets(0.dp)
    }
}
