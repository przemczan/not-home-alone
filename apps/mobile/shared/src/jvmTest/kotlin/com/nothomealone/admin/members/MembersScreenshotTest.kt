package com.nothomealone.admin.members

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.addMemberChoices
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Members (designs 14.1–14.3, 14.9–14.11 and 14.15) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: the Nowaks as Anna, an admin, sees them.
 */
@OptIn(ExperimentalTestApi::class)
class MembersScreenshotTest {
    private val scenes: Map<String, MembersUiState> =
        mapOf(
            "14.1-members" to MembersStates.state(),
            "14.2-add-member" to
                MembersStates.state().copy(addForm = MembersStates.addForm(addMemberChoices(MembersStates.annaViewer))),
            "14.3-invitations" to MembersStates.state(tab = MembersTab.Invitations),
            "14.9-invitation-link" to MembersStates.state().copy(issued = IssuedLinkShown.Invitation(MembersStates.issuedToEwa)),
            "14.10-no-invitations" to MembersStates.state(invitations = MembersStates.content(emptyList()), tab = MembersTab.Invitations),
            "14.11-members-load-error" to MembersStates.state(members = LoadState.Error(IOException("offline"))),
            "14.15-only-you" to MembersStates.state(members = MembersStates.content(listOf(MembersStates.anna))),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, state) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                MembersContent(
                                    uiState = state,
                                    actions = MembersActions(),
                                    snackbar = rememberSnackbarHostState(),
                                    textSharer = JvmTextSharer(),
                                    timeZone = MembersStates.timeZone,
                                )
                            }
                        }
                        waitForIdle()
                        // A sheet or dialog is a popup, a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
