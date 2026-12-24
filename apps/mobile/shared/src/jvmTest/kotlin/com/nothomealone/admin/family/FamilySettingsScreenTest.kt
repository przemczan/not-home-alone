package com.nothomealone.admin.family

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.admin.SettingsStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

/** Family and what opens from its dock, on its content with fixed states. */
@OptIn(ExperimentalTestApi::class)
class FamilySettingsScreenTest {
    private val events = mutableListOf<String>()
    private var uiState: FamilySettingsUiState by mutableStateOf(SettingsStates.family())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun switch(module: String): SemanticsMatcher = hasText(module) and isToggleable()

    private fun ComposeUiTest.show(state: FamilySettingsUiState) {
        uiState = state
        setContent {
            NhaTheme {
                FamilySettingsContent(
                    uiState = uiState,
                    actions =
                        FamilySettingsActions(
                            onRefresh = { events += "refresh" },
                            onSaveName = { events += "name $it" },
                            onTimeZoneChosen = { events += "zone $it" },
                            onSwitch = { module, on -> events += "switch ${module.key} ${if (on) "on" else "off"}" },
                            onSwitchOffConfirmed = { events += "confirm" },
                            onSwitchOffDismissed = { events += "cancel" },
                        ),
                    snackbar = rememberSnackbarHostState(),
                    clock = SettingsStates.clock,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun theNameSavesFromItsOwnPanel() =
        runComposeUiTest {
            show(SettingsStates.family())
            onNode(hasText("Everyone in The Nowaks uses these")).assertExists()

            onNode(button("Family name") and hasText("The Nowaks")).performClick()
            waitFor(button("Save the name"))
            onNode(hasSetTextAction()).performTextReplacement("Nowakowie")
            onNode(button("Save the name")).performClick()

            assertEquals(listOf("name Nowakowie"), events)
        }

    @Test
    fun aTimeZonePickedSavesAtOnce() =
        runComposeUiTest {
            show(SettingsStates.family())

            onNode(button("Time zone") and hasText("Warsaw")).performClick()
            waitFor(hasText("New events and due times use it"))
            onNode(button("This phone's") and hasText("Warsaw · 09:41")).assertExists()
            onNode(hasSetTextAction()).performTextInput("London")
            waitFor(button("London"))
            onNode(button("London")).performClick()

            assertEquals(listOf("zone Europe/London"), events)
        }

    @Test
    fun eachModuleSaysWhatItNeedsAndSwitches() =
        runComposeUiTest {
            show(SettingsStates.family())
            onNode(switch("Rewards") and hasText("Needs Tasks")).assertIsOn()

            uiState = SettingsStates.family(modules = SettingsStates.tasksOff)
            waitForIdle()
            onNode(switch("Rewards") and hasText("Switch on Tasks first")).assertIsOff()
            listOf("Tasks", "Rewards", "Notes").forEach { onNode(switch(it)).performScrollTo().performClick() }

            assertEquals(listOf("switch tasks on", "switch rewards on", "switch notes off"), events)
        }

    @Test
    fun theDockFindsAModuleAndSwitchesIt() =
        runComposeUiTest {
            show(SettingsStates.family())

            onNode(hasSetTextAction()).performTextInput("note")
            waitFor(button("Notes") and hasText("Modules"))
            onNode(button("Notes") and hasText("Modules")).performClick()
            // The option acts once the panel is gone.
            waitForIdle()

            assertEquals(listOf("switch notes off"), events)
        }

    @Test
    fun switchingOffAModuleOthersNeedAsksInTheDock() =
        runComposeUiTest {
            show(SettingsStates.switchingTasksOff)

            onNode(hasText("Switch off Tasks?")).assertExists()
            onNode(
                hasText("Rewards needs Tasks, so it is switched off too. Nothing is deleted, and you can switch both on again."),
            ).assertExists()
            onNode(button("Switch off both")).performClick()
            onNode(hasContentDescription("Close") and hasClickAction()).performClick()

            assertEquals(listOf("confirm", "cancel"), events)
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runComposeUiTest {
            show(FamilySettingsUiState(family = LoadState.Error(IOException("offline"))))

            onNode(hasText("The family settings didn't load")).assertExists()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(listOf("refresh"), events)
        }
}
