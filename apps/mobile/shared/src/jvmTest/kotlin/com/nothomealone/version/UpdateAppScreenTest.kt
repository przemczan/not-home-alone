package com.nothomealone.version

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.auth.testServer
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class UpdateAppScreenTest {
    @Test
    fun saysWhyAndComparesTheVersions() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    UpdateAppContent(
                        server = testServer,
                        appVersions = Versions("1.0.0", "v1"),
                        serverVersions = Versions("2.0.0", "v2"),
                        updateSource = AppUpdateSource.PlayStore,
                        onUpdate = {},
                        onLeaveApp = {},
                    )
                }
            }

            onNode(hasText("Update the app") and isHeading()).assertIsDisplayed()
            onNode(
                hasText(
                    "home.nowak.family runs a newer NotHomeAlone that this version of the app can't talk to. Update the app to go on.",
                ),
            ).assertIsDisplayed()
            onNode(hasText("This app") and hasText("1.0.0 · API v1")).assertIsDisplayed()
            onNode(hasText("Server") and hasText("2.0.0 · API v2")).assertIsDisplayed()
        }

    @Test
    fun theButtonFollowsTheBuildAndBackLeavesTheApp() =
        runComposeUiTest {
            var source by mutableStateOf(AppUpdateSource.PlayStore)
            var updates = 0
            var leaves = 0
            val back = SystemBack()
            setContent {
                back.Provide {
                    NhaTheme {
                        UpdateAppContent(
                            server = testServer,
                            appVersions = Versions("1.0.0", "v1"),
                            serverVersions = null,
                            updateSource = source,
                            onUpdate = { updates++ },
                            onLeaveApp = { leaves++ },
                        )
                    }
                }
            }
            val labels =
                mapOf(
                    AppUpdateSource.PlayStore to "Open the Play Store",
                    AppUpdateSource.FDroid to "Open F-Droid",
                    AppUpdateSource.Download to "Download the update",
                )

            labels.forEach { (shown, label) ->
                source = shown
                waitForIdle()
                onNode(hasText(label) and hasRole(Role.Button)).performClick()
            }
            assertEquals(AppUpdateSource.entries.toSet(), labels.keys)
            assertEquals(3, updates)
            // No check answered yet: only the app's own versions.
            onNode(hasText("Server")).assertDoesNotExist()

            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(1, leaves)
        }
}
