package com.nothomealone.admin.modules

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.SettingsStates
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

/** Settings › Modules (14.8, 14.14) on its content with fixed states, as the ViewModel drives it. */
@OptIn(ExperimentalTestApi::class)
class ModulesSettingsScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()
    private var uiState: ModulesSettingsUiState by mutableStateOf(SettingsStates.modules())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(state: ModulesSettingsUiState) {
        uiState = state
        setContent {
            back.Provide {
                NhaTheme {
                    ModulesSettingsContent(
                        uiState = uiState,
                        actions =
                            ModulesSettingsActions(
                                onRefresh = { events += "refresh" },
                                onSwitch = { module, on ->
                                    events += "switch ${module.key} ${if (on) "on" else "off"}"
                                    if (module.key == "tasks" && !on) {
                                        uiState = uiState.copy(confirmingOff = SettingsStates.switchingTasksOff)
                                    }
                                },
                                onSwitchOffConfirmed = {
                                    events += "confirm"
                                    uiState = uiState.copy(confirmingOff = null)
                                },
                                onSwitchOffDismissed = {
                                    events += "cancel"
                                    uiState = uiState.copy(confirmingOff = null)
                                },
                            ),
                        snackbar = rememberSnackbarHostState(),
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.inRow(
        key: String,
        text: String,
    ) = onNode(hasText(text) and hasAnyAncestor(hasTestTag("module-$key")), useUnmergedTree = true).assertExists()

    @Test
    fun eachModuleShowsItsNameAndWhetherItIsOnOrWhatItNeeds() =
        runComposeUiTest {
            show(SettingsStates.modules())

            inRow("shopping-list", "Shopping list")
            inRow("shopping-list", "On")
            inRow("tasks", "Tasks")
            inRow("tasks", "Off")
            inRow("rewards", "Rewards")
            inRow("rewards", "Needs Tasks")
            inRow("notes", "Notes")
        }

    @Test
    fun aSwitchSaysWhichWayItGoes() =
        runComposeUiTest {
            show(SettingsStates.modules())

            onNode(hasTestTag("module-switch-tasks")).performClick()
            onNode(hasTestTag("module-switch-rewards")).performClick()
            onNode(hasTestTag("module-switch-notes")).performClick()

            assertEquals(listOf("switch tasks on", "switch rewards on", "switch notes off"), events)
        }

    @Test
    fun switchingOffAModuleOthersNeedAsksWithTheWebsDialog() =
        runComposeUiTest {
            show(SettingsStates.modules(MembersStates.content(SettingsStates.allOn)))

            onNode(hasTestTag("module-switch-tasks")).performClick()
            waitFor(hasText("Switch off Tasks?"))
            onNode(hasText("Rewards needs Tasks, so it is switched off too. Nothing is deleted.")).assertExists()
            onNode(button("Cancel")).performClick()
            waitForIdle()

            onNode(hasTestTag("module-switch-tasks")).performClick()
            waitFor(hasText("Switch off Tasks?"))
            onNode(button("Switch off")).performClick()
            waitForIdle()

            assertEquals(listOf("switch tasks off", "cancel", "switch tasks off", "confirm"), events)
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runComposeUiTest {
            show(SettingsStates.modules(LoadState.Error(IOException("offline"))))

            onNode(hasText("Couldn't load the modules. Try again.")).assertExists()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(listOf("refresh"), events)
        }
}
