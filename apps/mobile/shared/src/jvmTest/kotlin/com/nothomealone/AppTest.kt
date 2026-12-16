package com.nothomealone

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.components.hasRole
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertNotNull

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

    @Test
    fun releaseBuildHasNoComponentCatalogue() =
        runComposeUiTest {
            setContent { App() }

            onNode(hasText("Component catalogue") and hasRole(Role.Button)).assertDoesNotExist()
        }

    @Test
    fun debugToolsOpenTheComponentCatalogue() =
        runComposeUiTest {
            setContent { App(debugTools = true) }

            val button = onNode(hasText("Component catalogue") and hasRole(Role.Button)).fetchSemanticsNode()
            val click = assertNotNull(button.config.getOrNull(SemanticsActions.OnClick)?.action)
            // Clicked on the UI thread, as a tap is: performClick runs it on the test's thread, where
            // NavController's lifecycle updates refuse to run ("must be called on the main thread").
            runOnUiThread { click() }

            onNode(hasText("Components") and isHeading()).assertIsDisplayed()
        }
}
