package com.nothomealone.admin.member

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * A member's page (designs 14.4–14.6, 14.12 and 14.13) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: Tomek as Anna, an admin, sees him.
 */
@OptIn(ExperimentalTestApi::class)
class MemberScreenshotTest {
    private val scenes: Map<String, MemberUiState> =
        mapOf(
            "14.4-member" to MemberStates.state(tab = MemberTab.Profile),
            "14.5-member-permissions" to
                MemberStates.state(tab = MemberTab.Permissions).copy(permissionDraft = mapOf("chat" to ModulePermission.View)),
            "14.6-member-access" to MemberStates.state(tab = MemberTab.Access),
            "14.12-member-sign-in" to MemberStates.state(tab = MemberTab.SignIn),
            "14.13-remove-member" to MemberStates.state(tab = MemberTab.Access).copy(confirming = MemberConfirmation.Remove),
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
                                MemberContent(
                                    uiState = state,
                                    actions = MemberActions(),
                                    snackbar = rememberSnackbarHostState(),
                                    textSharer = JvmTextSharer(),
                                    timeZone = MembersStates.timeZone,
                                    today = MemberStates.today,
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
