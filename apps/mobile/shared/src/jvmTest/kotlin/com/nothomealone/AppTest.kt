package com.nothomealone

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runComposeUiTest
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test

// On the desktop JVM: commonTest also runs as Android host tests, where Compose UI tests need a device
// (docs/mobile-app/decisions/0010-testing.md).
@OptIn(ExperimentalTestApi::class)
class AppTest {
    @Test
    fun opensThePlaceholderScreen() =
        runComposeUiTest {
            setContent { App() }

            onNodeWithText("NotHomeAlone").assertIsDisplayed()
        }

    @Test
    fun placeholderScreenLooksAsRecorded() =
        runComposeUiTest {
            setContent { App() }

            onRoot().captureRoboImage("screenshots/home.png")
        }
}
