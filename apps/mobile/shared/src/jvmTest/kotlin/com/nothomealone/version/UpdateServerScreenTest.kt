package com.nothomealone.version

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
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
class UpdateServerScreenTest {
    private var tries = 0
    private var opens = 0
    private var changes = 0
    private var leaves = 0
    private val back = SystemBack()

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(isAdmin: Boolean) {
        setContent {
            back.Provide {
                NhaTheme {
                    UpdateServerContent(
                        server = testServer,
                        appVersions = Versions("2.0.0", "v2"),
                        serverVersions = Versions("1.4.2", "v1"),
                        onTryAgain = { tries++ },
                        onOpenUpdates = if (isAdmin) ({ opens++ }) else null,
                        onChangeServer = { changes++ },
                        onLeaveApp = { leaves++ },
                    )
                }
            }
        }
    }

    @Test
    fun saysWhomToAskAndOffersTryAgainAndChangeServer() =
        runComposeUiTest {
            show(isAdmin = false)

            onNode(hasText("The server needs an update") and isHeading()).assertIsDisplayed()
            onNode(
                hasText(
                    "This app needs a newer NotHomeAlone on home.nowak.family. Ask whoever runs your family's server to update it.",
                ),
            ).assertIsDisplayed()
            onNode(hasText("This app") and hasText("2.0.0 · API v2")).assertIsDisplayed()
            onNode(hasText("Server") and hasText("1.4.2 · API v1")).assertIsDisplayed()

            onNode(button("Try again")).performClick()
            onNode(button("Change server")).performClick()
            assertEquals(1, tries)
            assertEquals(1, changes)
        }

    @Test
    fun onlyAnAdminGetsTheUpdatesPage() =
        runComposeUiTest {
            show(isAdmin = false)

            onNode(button("Open the server's updates page")).assertDoesNotExist()
        }

    @Test
    fun anAdminOpensTheUpdatesPage() =
        runComposeUiTest {
            show(isAdmin = true)

            onNode(button("Open the server's updates page")).performClick()
            assertEquals(1, opens)
        }

    @Test
    fun backLeavesTheApp() =
        runComposeUiTest {
            show(isAdmin = false)

            runOnUiThread { back.press() }
            waitForIdle()

            assertEquals(1, leaves)
            assertEquals(0, changes)
        }

    @Test
    fun theUpdatesPageIsTheWebsSettings() {
        assertEquals("https://home.nowak.family/settings/updates", testServer.updatesPage())
    }
}
