package com.nothomealone.settings

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.applock.LockAgain
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The app lock's row and panel in Settings, on the desktop JVM as in SettingsScreenTest. */
@OptIn(ExperimentalTestApi::class)
class AppLockPanelTest {
    private val events = mutableListOf<String>()

    private val actions =
        SettingsActions(
            onAppLockSwitched = { events += "switch $it" },
            onLockAgainChosen = { events += "again $it" },
            onOpenPhoneSettings = { events += "phone's settings" },
        )

    private val switch = hasText("Ask to unlock the app") and hasRole(Role.Switch)

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.showSettings(appLock: AppLockSetting?) {
        setContent {
            SettingsHost {
                SettingsContent(uiState = SettingsStates.anna, actions = actions, clock = SettingsStates.clock, appLock = appLock)
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.openThePanel(appLock: AppLockSetting) {
        showSettings(appLock)
        onNode(button("App lock")).performClick()
        waitFor(switch)
    }

    @Test
    fun whereItIsNotOfferedSettingsHasNoRow() =
        runComposeUiTest {
            showSettings(appLock = null)
            onNode(button("App lock")).assertDoesNotExist()
        }

    @Test
    fun theSwitchStaysUntilTheMemberUnlocked() =
        runComposeUiTest {
            openThePanel(AppLockSetting())
            onNode(switch).performClick()

            assertEquals(listOf("switch true"), events)
            onNode(switch).assertIsOff()
        }

    @Test
    fun aTimePickedSavesAndLeavesThePanelOpen() =
        runComposeUiTest {
            openThePanel(AppLockSetting(lockAgain = LockAgain.AfterOneMinute))
            onNode(button("After 1 minute") and !hasText("App lock")).assertIsSelected()
            onNode(button("After 15 minutes")).performClick()
            waitForIdle()

            assertEquals(listOf("again AfterFifteenMinutes"), events)
            onNode(switch).assertExists()
        }

    @Test
    fun withNoScreenLockItOpensThePhonesSettingsInstead() =
        runComposeUiTest {
            openThePanel(AppLockSetting(hasScreenLock = false))
            onNode(switch).assertIsNotEnabled()
            onNode(button("Open the phone's settings")).performClick()

            assertEquals(listOf("phone's settings"), events)
        }
}
