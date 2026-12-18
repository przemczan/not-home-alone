package com.nothomealone.admin.family

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.SettingsStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals

/** Settings › Family (14.7) on its content with fixed states, as the ViewModel drives it. */
@OptIn(ExperimentalTestApi::class)
class FamilySettingsScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()
    private var uiState: FamilySettingsUiState by mutableStateOf(SettingsStates.family())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(state: FamilySettingsUiState) {
        uiState = state
        setContent {
            back.Provide {
                NhaTheme {
                    FamilySettingsContent(
                        uiState = uiState,
                        actions =
                            FamilySettingsActions(
                                onRetry = { events += "retry" },
                                onNameChange = { uiState = uiState.copy(name = it) },
                                onTimeZoneChosen = {
                                    events += "zone $it"
                                    uiState = uiState.copy(timeZone = it)
                                },
                                onSave = { events += "save" },
                            ),
                        snackbar = rememberSnackbarHostState(),
                        deviceTimeZone = "Europe/Warsaw",
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun theFormShowsTheNameAndTimeZoneAndSavesOnceChanged() =
        runComposeUiTest {
            show(SettingsStates.family())

            onNode(hasText("Family name (optional)")).assertExists()
            onNode(hasText("Up to 60 characters. Left empty, the app shows NotHomeAlone.")).assertExists()
            onNode(hasText("New events and due times use it.")).assertExists()
            onNode(hasTestTag("family-save")).assertIsNotEnabled()

            onNode(hasTestTag("family-name")).performTextReplacement("Nowakowie")
            waitForIdle()
            assertEquals("Nowakowie", uiState.name)
            onNode(hasTestTag("family-save")).assertIsEnabled()
            onNode(hasTestTag("family-save")).performClick()
            assertEquals(listOf("save"), events)
        }

    @Test
    fun aNameTooLongSaysSo() =
        runComposeUiTest {
            show(SettingsStates.family().copy(name = "N".repeat(61)))

            onNode(hasText("Use at most 60 characters."), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theTimeZoneOpensTheZonesWithThePhonesFirst() =
        runComposeUiTest {
            show(SettingsStates.family())

            onNode(hasTestTag("family-time-zone"), useUnmergedTree = true).performClick()
            waitFor(hasText("Use this device's zone (Europe/Warsaw)"))
        }

    @Test
    fun aLoadErrorOffersTryAgain() =
        runComposeUiTest {
            show(SettingsStates.family(settings = LoadState.Error(IOException("offline"))))

            onNode(hasText("Couldn't load the family settings.")).assertExists()
            onNode(hasTestTag("family-save")).assertDoesNotExist()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(listOf("retry"), events)
        }
}
