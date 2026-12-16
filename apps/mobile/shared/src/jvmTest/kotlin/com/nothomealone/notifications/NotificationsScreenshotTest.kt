package com.nothomealone.notifications

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * The Notifications list (design 3.2), with Unread and Earlier sections, in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/3.2-notifications-<light|dark>.png`. The notifications are
 * NotificationsScreenTest's, at a fixed time in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class NotificationsScreenshotTest {
    private fun server() =
        NotificationsServer(
            pages =
                mapOf(
                    null to
                        pageJson(
                            listOf(
                                notificationJson(
                                    "n3",
                                    "2026-12-16T09:12:00Z",
                                    titleKey = "admin-reset.title",
                                    bodyKey = "admin-reset.body",
                                    params = """{"adminName":"Tomek"}""",
                                    link = "/settings/audit-log",
                                ),
                                notificationJson(
                                    "n2",
                                    "2026-12-15T18:05:00Z",
                                    titleKey = "backup-failed.title",
                                    bodyKey = "backup-failed.body",
                                    params = """{"context":"out-of-space","day":"15 December"}""",
                                ),
                                notificationJson("n1", "2026-12-14T03:10:00Z", readAt = "2026-12-14T08:00:00Z"),
                            ),
                            nextCursor = "c1",
                        ),
                    "c1" to pageJson(listOf(notificationJson("n0", "2025-11-02T08:00:00Z", readAt = "2025-11-02T09:00:00Z"))),
                ),
        )

    @Test
    fun theListLooksAsRecorded() {
        val failures = mutableListOf<String>()
        listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
            val path = "screenshots/screens/3.2-notifications-${mode.name.lowercase()}.png"
            val server = server()
            try {
                runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                    setContent {
                        NhaTheme(mode) {
                            NotificationsScreen(
                                navigator = NoNavigation,
                                repository = server.repository,
                                now = { Instant.parse("2026-12-16T10:00:00Z") },
                                timeZone = TimeZone.UTC,
                            )
                        }
                    }
                    // The second page too, so no loading row is left at the end.
                    waitFor(hasText("2 November 2025", substring = true))
                    waitForIdle()
                    onRoot().captureRoboImage(path)
                }
            } catch (error: AssertionError) {
                failures += "$path: ${error.message}"
            } catch (error: Exception) {
                fail("$path couldn't be rendered", error)
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
