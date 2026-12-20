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
import com.nothomealone.profile.image.LoadedPhoto
import com.nothomealone.profile.image.PickedPhoto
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
 * The profile (designs 4.1–4.4) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ProfileContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ProfileScreenshotTest {
    private class Scene(
        val uiState: ProfileUiState,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val photo = LoadedPhoto(PickedPhoto("content://photo", isCapture = false), gradient(), width = 4000, height = 3000)

    private val scenes: Map<String, Scene> =
        mapOf(
            "4.1-profile" to Scene(ProfileContentStates.loaded(ProfileContentStates.anna)),
            "4.1-profile-email-pending" to Scene(ProfileContentStates.loaded(ProfileContentStates.annaPending)),
            "4.1-profile-email-dialog" to
                Scene(ProfileContentStates.loaded(ProfileContentStates.annaPending)) {
                    clickOnUiThread(hasText("Email address") and hasRole(Role.Button))
                    waitFor(hasText("Confirm") and hasRole(Role.Button))
                },
            "4.1-profile-custom-colour" to Scene(ProfileContentStates.loaded(ProfileContentStates.anna.copy(colour = "#3a7bd5"))),
            "4.1-colour-picker" to
                Scene(ProfileContentStates.loaded(ProfileContentStates.anna.copy(colour = "#3a7bd5"))) {
                    clickOnUiThread(hasContentDescription("Custom colour") and hasRole(Role.RadioButton))
                    waitFor(hasText("Use this colour") and hasRole(Role.Button))
                },
            "4.2-photo-sheet" to
                Scene(ProfileContentStates.loaded(ProfileContentStates.anna)) {
                    // As a tap on the phone does, which leaves no focus ring behind.
                    clickOnUiThread(hasContentDescription("Change photo") and hasRole(Role.Button))
                    waitFor(hasText("Choose from gallery"))
                },
            "4.3-crop" to Scene(ProfileContentStates.loaded(ProfileContentStates.anna, ProfileProgress(crop = CropState.Ready(photo)))),
            "4.4-sign-out" to
                Scene(ProfileContentStates.loaded(ProfileContentStates.anna, ProfileProgress(unsentChanges = 3))) {
                    waitFor(hasText("Stay signed in"))
                },
        )

    @Composable
    private fun Screen(uiState: ProfileUiState) {
        ProfileContent(uiState = uiState, actions = ProfileActions(), snackbar = rememberSnackbarHostState(), currentYear = 2026)
    }

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { Screen(scene.uiState) } }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        // A sheet or a dialog is a popup, a root of its own over the screen's: the last root shows both.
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
