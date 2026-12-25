package com.nothomealone.admin.members

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.SettingsHost
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Members and what opens from its dock in light and dark, on a 360 × 780 dp phone, those whose key ends in `text-200`
 * at 200% text, as `screenshots/screens/<key>-<light|dark>.png`: the Nowaks as Anna, an admin, and Tomek, a Parent, see them.
 */
@OptIn(ExperimentalTestApi::class)
class MembersScreenshotTest {
    /** A state, and what is tapped, one after another, to open what is drawn. */
    private class Scene(
        val uiState: MembersUiState,
        vararg val tapped: String,
        val typed: String? = null,
    )

    private val members = MembersStates.state()
    private val many =
        MembersStates.state(
            members = MembersStates.content(MembersStates.many),
            invitations =
                MembersStates.content(List(6) { MembersStates.toEwa.copy(id = "inv-$it", email = "guest$it@poczta.example") }),
        )
    private val toEwa = "ewa.kowalska@gmail.com"
    private val account =
        MembersStates.addForm(way = AddWay.Create).copy(displayName = "Zosia", username = "zosia")
    private val taken = account.copy(displayName = "Jan", username = "jan", usernameTaken = UsernameError.Taken("jan2"))
    private val childOnly = MembersStates.addForm(MembersStates.tomekViewer).copy(displayName = "Zosia", username = "zosia")
    private val invitationLink = members.copy(issued = IssuedLinkShown.Invitation(MembersStates.issuedToEwa))
    private val notEmailed =
        IssuedLinkShown.Invitation(MembersStates.issuedToEwa.copy(email = InvitationEmail.NotSet), resent = true)

    private val scenes =
        mapOf(
            "14.1-members" to Scene(members),
            "14.1-members-text-200" to Scene(members),
            "14.1-members-many" to Scene(many),
            "14.1-members-many-text-200" to Scene(many),
            "14.1-members-parent" to Scene(MembersStates.state(MembersStates.tomekViewer)),
            "14.1-members-options" to Scene(members, "More options"),
            "14.1-members-find" to Scene(members, typed = "Zo"),
            "14.1-members-loading" to Scene(members.copy(members = LoadState.Loading, invitations = LoadState.Loading)),
            "14.1-members-offline" to Scene(members.copy(offline = true)),
            "14.1-members-no-invitations-loaded" to
                Scene(members.copy(invitations = LoadState.Error(IOException("offline")))),
            "14.2-add-member" to Scene(members.copy(addForm = MembersStates.addForm())),
            "14.2-add-member-text-200" to Scene(members.copy(addForm = MembersStates.addForm())),
            "14.2-add-member-email" to Scene(members.copy(addForm = MembersStates.addForm().copy(email = toEwa))),
            "14.2-add-member-account" to Scene(members.copy(addForm = account)),
            "14.2-add-member-account-text-200" to Scene(members.copy(addForm = account)),
            "14.2-add-member-taken" to Scene(members.copy(addForm = taken)),
            "14.2-add-child" to Scene(MembersStates.state(MembersStates.tomekViewer).copy(addForm = childOnly)),
            "14.3-invitation" to Scene(members, toEwa),
            // Near enough the top to be tapped at this size.
            "14.3-invitation-text-200" to Scene(MembersStates.state(members = MembersStates.content(listOf(MembersStates.anna))), toEwa),
            "14.3-invitation-options" to Scene(members, toEwa, "More options"),
            "14.3-invitation-link-only" to Scene(members, "Invitation link"),
            "14.3-take-invitation-back" to Scene(members.copy(confirmingRevoke = MembersStates.toEwa)),
            "14.9-invitation-link" to Scene(invitationLink),
            "14.9-invitation-link-text-200" to Scene(invitationLink),
            "14.9-invitation-link-not-emailed" to Scene(members.copy(issued = notEmailed)),
            "14.9-set-up-link" to Scene(members.copy(issued = IssuedLinkShown.SetupLink("Zosia", MembersStates.setupLink))),
            "14.11-members-load-error" to Scene(MembersStates.state(members = LoadState.Error(IOException("offline")))),
            "14.15-only-you" to
                Scene(
                    MembersStates.state(
                        members = MembersStates.content(listOf(MembersStates.anna)),
                        invitations = MembersStates.content(emptyList()),
                    ),
                ),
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
            SettingsHost(mode) {
                WithFontScale(fontScale) {
                    MembersContent(scene.uiState, MembersActions(), rememberSnackbarHostState(), MembersStates.clock)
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
        scene.typed?.let { onNode(hasSetTextAction()).performTextInput(it) }
        waitForIdle()
        onAllNodes(isRoot()).onFirst().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
