package com.nothomealone.admin.member

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates
import com.nothomealone.location.connections.ChildConnectionsRows
import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * A member's page and what opens from its dock in light and dark, on a 360 × 780 dp phone, those whose key ends in
 * `text-200` at 200% text, as `screenshots/screens/<key>-<light|dark>.png`: mostly Ola and Tomek as Anna, an admin, sees them.
 */
@OptIn(ExperimentalTestApi::class)
class MemberScreenshotTest {
    /** A state, and what is tapped, one after another, to open what is drawn. */
    private class Scene(
        val uiState: MemberUiState,
        vararg val tapped: String,
        /** What a module lets a Parent set for the Child, as Location's. */
        val childSettings: (@Composable () -> Unit)? = null,
    )

    private val ola = MemberStates.olasPage()
    private val tomek = MemberStates.state()
    private val olasForm = MemberProfileForm.of(MemberStates.ola)
    private val offline = IOException("offline")
    private val password = OneTimePasswordForm(password = "zielony-rower-42")

    private fun connections(choice: ConnectionsChoice) = ConnectionsChoiceUiState(LoadState.Content(choice, LocationStates.LOADED_AT))

    private val scenes =
        mapOf(
            "14.4-member" to Scene(ola),
            "14.4-member-text-200" to Scene(ola),
            "14.4-member-connections" to
                Scene(ola, childSettings = { ChildConnectionsRows(connections(LocationStates.annaKnown), "Ola") }),
            "14.4-member-connections-unknown" to
                Scene(
                    ola,
                    childSettings = {
                        val unknown = LocationStates.annaKnown.copy(unknownBecause = UnknownBecause.NoRecentPosition)
                        ChildConnectionsRows(connections(unknown), "Ola")
                    },
                ),
            "14.4-member-parent" to Scene(tomek),
            "14.4-member-loading" to Scene(MemberUiState(viewer = MembersStates.annaViewer)),
            "14.4-member-load-error" to Scene(MemberUiState(viewer = MembersStates.annaViewer, member = LoadState.Error(offline))),
            "14.4-member-part-not-loaded" to
                Scene(ola.copy(permissions = LoadState.Error(offline), ssoLinks = LoadState.Error(offline), offline = true)),
            "14.4-member-disabled" to Scene(MemberStates.state(member = MemberStates.disabledJan, ssoLinks = emptyList())),
            "14.4-member-nothing-to-change" to
                Scene(MemberStates.state(viewer = MembersStates.tomekViewer, member = MembersStates.ewa)),
            "14.4-member-own-page" to Scene(MemberStates.state(member = MembersStates.anna)),
            "14.4-edit-member" to Scene(ola.copy(profileForm = olasForm)),
            "14.4-edit-member-text-200" to Scene(ola.copy(profileForm = olasForm)),
            "14.4-edit-member-taken" to Scene(ola.copy(profileForm = olasForm.copy(username = "jan", usernameTaken = true))),
            "14.4-member-birthday" to Scene(ola.copy(profileForm = olasForm.copy(displayName = "Olga")), "Birthday"),
            "14.4-member-photo" to Scene(ola, "More options", "Change photo"),
            "14.5-member-permission" to Scene(ola, "Calendar"),
            "14.5-member-permission-text-200" to Scene(ola, "Shopping list"),
            "14.6-member-options" to Scene(tomek, "More options"),
            "14.6-member-options-text-200" to Scene(tomek, "More options"),
            "14.12-new-password" to Scene(ola, "New password"),
            "14.12-one-time-password" to Scene(ola.copy(oneTimePassword = password)),
            "14.12-one-time-password-text-200" to Scene(ola.copy(oneTimePassword = password)),
            "14.12-member-set-up-link" to Scene(ola.copy(issued = IssuedLinkShown.SetupLink("Ola", MembersStates.setupLink))),
            "14.12-sign-out-everywhere" to Scene(ola.copy(confirming = MemberConfirmation.EndSessions)),
            "14.12-unlink" to Scene(tomek.copy(confirming = MemberConfirmation.Unlink(MembersStates.googleLink))),
            "14.13-remove-member" to Scene(ola.copy(confirming = MemberConfirmation.Remove)),
            "14.13-remove-member-text-200" to Scene(ola.copy(confirming = MemberConfirmation.Remove)),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, fontScale = if (key.endsWith("text-200")) 2f else 1f, path = path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        fontScale: Float,
        path: String,
    ) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
        setContent {
            NhaTheme(mode) {
                WithFontScale(fontScale) {
                    MemberContent(
                        scene.uiState,
                        MemberActions(onMessage = {}, onShowOnMap = {}),
                        rememberSnackbarHostState(),
                        clock = MembersStates.clock,
                        childSettings = scene.childSettings,
                    )
                }
            }
        }
        waitForIdle()
        // The spinner shows only once loading takes a moment.
        if ("-loading-" in path) mainClock.advanceTimeBy(400)
        scene.tapped.forEach { name ->
            clickOnUiThread((hasText(name) or hasContentDescription(name)) and hasClickAction())
            waitForIdle()
        }
        onAllNodes(isRoot()).onFirst().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
