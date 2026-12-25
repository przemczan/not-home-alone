package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.image.LoadedPhoto
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The profile in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ProfileContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ProfileScreenshotTest {
    private class Scene(
        val uiState: ProfileUiState = ProfileContentStates.loaded(ProfileContentStates.anna),
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    /** Opens the rows named [texts] one after another, as taps on the phone do, which leave no focus ring behind. */
    private fun open(vararg texts: String): ComposeUiTest.() -> Unit =
        {
            texts.forEach { text ->
                waitFor(hasText(text) and hasRole(Role.Button))
                clickOnUiThread(hasText(text) and hasRole(Role.Button))
                waitForIdle()
            }
        }

    private val photo = LoadedPhoto(PickedPhoto("content://photo", isCapture = false), gradient(), width = 4000, height = 3000)

    private val scenes: Map<String, Scene> =
        mapOf(
            "4.1-profile" to Scene(),
            "4.1-profile-text-200" to Scene(fontScale = 2f),
            "4.1-profile-loading" to Scene(ProfileUiState()),
            "4.1-profile-could-not-load" to Scene(ProfileUiState(profile = LoadState.Error(IllegalStateException()))),
            "4.1-profile-options" to
                Scene {
                    clickOnUiThread(hasContentDescription("More options"))
                    waitFor(hasText("Open on the web"))
                },
            "4.1-name" to Scene(act = open("Name")),
            "4.1-name-text-200" to Scene(fontScale = 2f, act = open("Name")),
            "4.1-birthday" to Scene(born, act = open("Birthday")),
            "4.1-birthday-text-200" to Scene(born, fontScale = 2f, act = open("Birthday")),
            "4.1-email" to Scene(ProfileContentStates.loaded(ProfileContentStates.annaLinkSent), act = open("Email")),
            "4.1-email-text-200" to
                Scene(
                    ProfileContentStates.loaded(ProfileContentStates.annaPending.copy(emailConfirmationAvailable = false)),
                    fontScale = 2f,
                    act = open("Email"),
                ),
            "4.1-language" to Scene(act = open("Language")),
            "4.1-time-zone" to Scene(ProfileContentStates.loaded(ProfileContentStates.ola), act = open("Time zone")),
            "4.1-time-zone-text-200" to Scene(fontScale = 2f, act = open("Time zone")),
            "4.1-colour-picker" to Scene(customColour, act = open("Photo and colour", "Custom colour")),
            "4.1-colour-picker-text-200" to Scene(customColour, fontScale = 2f, act = open("Photo and colour", "Custom colour")),
            "4.1-delete-account" to
                Scene {
                    clickOnUiThread(hasContentDescription("More options"))
                    open("Delete my account")()
                },
            "4.2-photo" to Scene(act = open("Photo and colour")),
            "4.2-photo-text-200" to Scene(customColour, fontScale = 2f, act = open("Photo and colour")),
            "4.3-crop" to Scene(cropping),
            "4.3-crop-text-200" to Scene(cropping, fontScale = 2f),
            "4.4-sign-out" to Scene(signingOut(unsentChanges = 0)),
            "4.4-sign-out-unsent" to Scene(signingOut(unsentChanges = 3)),
        )

    private val born get() =
        ProfileContentStates.loaded(ProfileContentStates.anna.copy(birthday = Birthday(day = 14, month = 9, year = 1988)))
    private val customColour get() = ProfileContentStates.loaded(ProfileContentStates.anna.copy(colour = "#3a7bd5"))
    private val cropping get() =
        ProfileContentStates.loaded(ProfileContentStates.anna, ProfileProgress(crop = CropState.Ready(photo)))

    private fun signingOut(unsentChanges: Int) =
        ProfileContentStates.loaded(ProfileContentStates.anna).copy(signOut = SignOutQuestion(unsentChanges))

    @Composable
    private fun Screen(uiState: ProfileUiState) {
        ProfileContent(uiState, ProfileActions(), rememberSnackbarHostState(), clock = ProfileContentStates.clock)
    }

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { WithFontScale(scene.fontScale) { Screen(scene.uiState) } } }
                        waitForIdle()
                        // The spinner shows only once loading takes a moment.
                        if ("-loading-" in path) mainClock.advanceTimeBy(400)
                        scene.act(this)
                        waitForIdle()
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

        /** A made-up landscape photo: a sky-to-sand gradient with a sun, at the preview's size. */
        fun gradient(): ImageBitmap {
            val bitmap = ImageBitmap(400, 300)
            CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, Canvas(bitmap), Size(400f, 300f)) {
                drawRect(Brush.verticalGradient(listOf(Color(0xFF3B82F6), Color(0xFFF9A8D4), Color(0xFFF59E0B))))
                drawCircle(Color(0xFFFDE68A), radius = 50f, center = Offset(260f, 120f))
                drawRect(Color(0xFF10B981), topLeft = Offset(0f, 230f), size = Size(400f, 70f))
            }
            return bitmap
        }
    }
}
