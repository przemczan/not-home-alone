package com.nothomealone.ui.components

import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class OfflineBannerTest {
    @Test
    fun itIsAPoliteLiveRegionWithItsText() =
        runComposeUiTest {
            setContent { NhaTheme { OfflineBanner(text = "Offline · since 08:30", modifier = Modifier.testTag(BANNER)) } }

            onNode(
                hasText("Offline · since 08:30") and
                    SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite),
            ).assertExists()
            onNode(hasClickAction()).assertDoesNotExist()
            onNodeWithTag(BANNER).assertHeightIsAtLeast(NhaSpacing.space12)
        }

    private companion object {
        const val BANNER = "banner"
    }
}
