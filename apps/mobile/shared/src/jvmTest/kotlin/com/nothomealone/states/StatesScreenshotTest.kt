package com.nothomealone.states

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellChrome
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.NewerAppBanner
import com.nothomealone.version.NewerAppNotice
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * The loading and reach states (designs 11.7, 11.8, 11.13, 11.14) and the newer-app banner (12.3) in light
 * and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`.
 * Tab roots draw their top bar with a fixed shell chrome: Anna Nowak, three unread notifications.
 */
@OptIn(ExperimentalTestApi::class)
class StatesScreenshotTest {
    private val loadedAt = Instant.parse("2026-12-15T08:30:00Z")
    private val unreachable = java.io.IOException("No route to host")

    private val screens: Map<String, @Composable () -> Unit> =
        mapOf(
            "11.7-error" to { TabRoot("Notes") { notes(LoadState.Error(unreachable)) } },
            "11.8-loaded-at" to {
                TabRoot("Notes") { notes(LoadState.Content(NOTES, loadedAt, staleError = unreachable)) }
            },
            "11.13-switched-off" to { SwitchedOffScreen(module = "Tasks", onGoToToday = {}, onBack = {}) },
            "11.14-not-available" to { NotAvailableScreen(title = "Manage rewards", onBack = {}) },
            "12.3-newer-app" to {
                TabRoot("Nowakowie", logo = true, banners = { NewerAppNotice(NewerAppBanner.Available, onUpdate = {}, onDismiss = {}) })
            },
            "12.3-newer-app-update-by" to {
                TabRoot(
                    "Nowakowie",
                    logo = true,
                    banners = {
                        NewerAppNotice(
                            NewerAppBanner.UpdateBy(Instant.parse("2027-01-10T12:00:00Z")),
                            onUpdate = {},
                            onDismiss = {},
                            timeZone = TimeZone.UTC,
                        )
                    },
                )
            },
        )

    @Composable
    private fun notes(state: LoadState<List<String>>) {
        ScreenState(
            state = state,
            errorTitle = "Couldn't load the notes",
            onRetry = {},
            skeleton = { Skeleton(Modifier.size(48.dp)) },
            timeZone = TimeZone.UTC,
        ) { notes -> Column { notes.forEach { ListRow(title = it, trailing = { ListRowChevron() }, onClick = {}) } } }
    }

    /** A tab root: its top bar with the shell's bell and avatar, the [banners] under it, then [content]. */
    @Composable
    private fun TabRoot(
        title: String,
        logo: Boolean = false,
        banners: @Composable () -> Unit = {},
        content: @Composable () -> Unit = {},
    ) {
        val chrome =
            ShellChrome(
                member = SignedInMember("m1", "Anna Nowak", isAdmin = true, role = MemberRole.Parent, colour = "teal"),
                avatarPhotoUrl = null,
                unreadNotifications = 3,
                onOpenNotifications = {},
                onOpenAccount = {},
                banners = banners,
            )
        CompositionLocalProvider(LocalShellChrome provides chrome) {
            Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
                TabRootTopBar(title = title, logo = logo)
                content()
            }
        }
    }

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        screens.forEach { (key, screen) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { screen() } }
                        onRoot().captureRoboImage(path)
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
        val NOTES = listOf("Christmas menu", "Gift ideas", "Wi-Fi password", "Holiday packing list")
    }
}
