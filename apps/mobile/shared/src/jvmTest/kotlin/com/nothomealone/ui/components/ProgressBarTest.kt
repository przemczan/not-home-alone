package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasProgressBarRangeInfo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class ProgressBarTest {
    @Test
    fun determinateExposesItsRangeAndIndeterminateIsBusy() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        ProgressBar(progress = 0.64f, contentDescription = "Upload")
                        ProgressBar(progress = null, contentDescription = "Sync")
                    }
                }
            }

            onNode(hasContentDescription("Upload") and hasProgressBarRangeInfo(ProgressBarRangeInfo(0.64f, 0f..1f))).assertExists()
            onNode(hasContentDescription("Sync") and hasProgressBarRangeInfo(ProgressBarRangeInfo.Indeterminate)).assertExists()
        }
}
