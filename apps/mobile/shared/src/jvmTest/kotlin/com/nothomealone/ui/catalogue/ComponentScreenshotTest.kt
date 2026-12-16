package com.nothomealone.ui.catalogue

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Every component of the catalogue in light and dark, at the default and the largest (200%) font
 * scale, 360 dp wide (docs/mobile-app/decisions/0010-testing.md), as
 * `screenshots/components/<key>-<light|dark>-<100|200>.png`.
 *
 * One test renders them all, each in a window of its own. A difference in one image doesn't stop the
 * others: the test fails at the end naming every image that changed.
 */
@OptIn(ExperimentalTestApi::class)
class ComponentScreenshotTest {
    private val modes = listOf(ThemeMode.Light, ThemeMode.Dark)
    private val fontScales = listOf(1f, 2f)

    @Test
    fun everyComponentLooksAsRecorded() {
        val failures = mutableListOf<String>()
        catalogueEntries.forEach { entry ->
            modes.forEach { mode ->
                fontScales.forEach { fontScale ->
                    val path = "screenshots/components/${entry.key}-${mode.name.lowercase()}-${(fontScale * 100).toInt()}.png"
                    try {
                        capture(entry, mode, fontScale, path)
                    } catch (error: AssertionError) {
                        failures += "$path: ${error.message}"
                    } catch (error: Exception) {
                        fail("$path couldn't be rendered", error)
                    }
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        entry: CatalogueEntry,
        mode: ThemeMode,
        fontScale: Float,
        path: String,
    ) {
        // A window far taller than any sample at 200%, so the captured node is never cut off.
        runDesktopComposeUiTest(width = WINDOW_WIDTH, height = WINDOW_HEIGHT) {
            setContent {
                val density = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(density = density.density, fontScale = fontScale)) {
                    Box(modifier = Modifier.testTag(PREVIEW_TAG).width(360.dp).wrapContentHeight()) {
                        ComponentPreview(mode = mode, modifier = Modifier.fillMaxWidth()) { entry.samples() }
                    }
                }
            }

            val preview = onNodeWithTag(PREVIEW_TAG)
            val bottom = preview.fetchSemanticsNode().boundsInRoot.bottom
            assertTrue(bottom < WINDOW_HEIGHT, "The sample is ${bottom.toInt()} px tall, taller than the $WINDOW_HEIGHT px window")
            preview.captureRoboImage(path)
        }
    }

    private companion object {
        const val PREVIEW_TAG = "component-preview"
        const val WINDOW_WIDTH = 1024
        const val WINDOW_HEIGHT = 4000
    }
}
