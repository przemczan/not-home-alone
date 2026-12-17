package com.nothomealone.settings.notifications

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Notifications (5.2) and its quiet hours sheet (5.3), on their content with fixed states. */
@OptIn(ExperimentalTestApi::class)
class NotificationSettingsScreenTest {
    private val events = mutableListOf<String>()

    private val actions =
        NotificationSettingsActions(
            onInAppChange = { type, inApp -> events += "${type.type} inApp $inApp" },
            onPushChange = { type, push -> events += "${type.type} push $push" },
            onEmailChange = { type, email -> events += "${type.type} email $email" },
            onOpenProfile = { events += "open profile" },
            onSaveQuietHours = { events += "save $it" },
        )

    private fun ComposeUiTest.show(
        uiState: NotificationSettingsUiState,
        deviceSection: NotificationsDeviceSection = NotificationsDeviceSection.None,
    ) {
        setContent {
            NhaTheme {
                NotificationSettingsContent(
                    uiState = uiState,
                    actions = actions,
                    snackbar = rememberSnackbarHostState(),
                    deviceSection = deviceSection,
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.top(matcher: SemanticsMatcher): Float =
        onNode(matcher, useUnmergedTree = true)
            .fetchSemanticsNode()
            .boundsInRoot.top

    @Test
    fun theTypesAreTheServersByModuleWithAdminAlertsLast() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))

            val chat = top(hasText("CHAT"))
            val tasks = top(hasText("TASKS"))
            val adminAlerts = top(hasText("ADMIN ALERTS"))
            assertTrue(chat < tasks && tasks < adminAlerts, "Chat, Tasks, then Admin alerts: $chat, $tasks, $adminAlerts")
            assertTrue(top(hasText("Someone mentioned you in chat")) in chat..tasks)
            assertTrue(top(hasText("Backup failed")) > adminAlerts)

            // Two switches for each of the server's types, a third for those emailed, and no other.
            val types = NotificationSettingsStates.short.types
            assertEquals(2 * types.size + types.count { it.emailOffered }, onAllNodes(hasRole(Role.Switch)).fetchSemanticsNodes().size)
        }

    @Test
    fun eachSwitchIsNamedForItsTypeAndColumnAndSaysWhatItBecomes() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))

            onNode(hasContentDescription("New messages in General and family rooms, in the app")).assertIsOn()
            onNode(hasContentDescription("New messages in General and family rooms, push")).assertIsOff()
            onNode(hasContentDescription("A task was given to you, push")).performClick()
            onNode(hasContentDescription("New messages in General and family rooms, push")).performClick()

            assertEquals(listOf("tasks.task-given push false", "chat.room-message push true"), events)
        }

    @Test
    fun theEmailSwitchIsNamedForItsTypeAndSaves() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))

            onNode(hasContentDescription("Backup failed, email")).assertIsOn().assertIsEnabled()
            onNode(hasContentDescription("A task was given to you, email")).assertIsOff().performClick()

            assertEquals(listOf("tasks.task-given email true"), events)
            onNode(hasText("Go to your profile")).assertDoesNotExist()
        }

    @Test
    fun chatsTypesHaveNoEmailSwitchButSayWhy() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))

            onNode(hasContentDescription("Someone mentioned you in chat, email")).assertDoesNotExist()
            onNode(hasContentDescription("New messages in General and family rooms, email")).assertDoesNotExist()
            // One empty cell for each chat type, read out by a screen reader.
            assertEquals(2, onAllNodes(hasContentDescription("Email isn't offered for this notification")).fetchSemanticsNodes().size)
        }

    @Test
    fun withoutAConfirmedEmailTheEmailSwitchesAreDisabledAndTheAlertLeadsToTheProfile() =
        runComposeUiTest {
            val settings = NotificationSettingsStates.short.copy(emailAvailability = EmailAvailability.NoConfirmedEmail)
            show(NotificationSettingsStates.loaded(settings))

            onNode(hasContentDescription("Backup failed, email")).assertIsNotEnabled()
            onNode(hasContentDescription("A task was given to you, email")).assertIsNotEnabled()
            onNode(hasContentDescription("A task was given to you, push")).assertIsEnabled()
            assertTrue(top(hasText("Confirm your email address to get notifications by email.")) < top(hasText("QUIET HOURS")))

            onNode(hasText("Go to your profile") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("open profile"), events)
        }

    @Test
    fun withoutAMailServerTheEmailSwitchesAreDisabledAndTheAlertSaysAnAdminSetsItUp() =
        runComposeUiTest {
            val settings = NotificationSettingsStates.short.copy(emailAvailability = EmailAvailability.EmailNotSet)
            show(NotificationSettingsStates.loaded(settings))

            onNode(hasContentDescription("Backup failed, email")).assertIsNotEnabled()
            onNode(hasContentDescription("A task was given to you, email")).assertIsNotEnabled()
            onNode(
                hasText("Email isn't set up on this server. An admin can set it up in Settings › Email."),
                useUnmergedTree = true,
            ).assertExists()
            onNode(hasText("Go to your profile")).assertDoesNotExist()
        }

    @Test
    fun theThreeColumnsFitA360DpPhoneAtTheLargestFontScale() =
        runComposeUiTest {
            // A type with all three switches, near the top so the list draws it at this size.
            val short = NotificationSettingsStates.short
            val tasksOnly = short.copy(types = short.types.filter { it.moduleKey == "tasks" })
            setContent {
                WithFontScale(2f) {
                    NhaTheme {
                        Box(modifier = Modifier.width(360.dp)) {
                            NotificationSettingsContent(
                                uiState = NotificationSettingsStates.loaded(tasksOnly),
                                actions = actions,
                                snackbar = rememberSnackbarHostState(),
                                deviceSection = NotificationsDeviceSection.None,
                            )
                        }
                    }
                }
            }
            waitForIdle()

            val label = onNode(hasText("A task was given to you"), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            val email = onNode(hasContentDescription("A task was given to you, email")).fetchSemanticsNode().boundsInRoot
            val inApp = onNode(hasContentDescription("A task was given to you, in the app")).fetchSemanticsNode().boundsInRoot
            assertTrue(label.width > 0f && label.right <= inApp.left, "The type's name keeps its room: $label, $inApp")
            with(density) { assertTrue(email.right <= 360.dp.toPx(), "The email switch is on the screen: $email") }
        }

    @Test
    fun theSwitchesStayEnabledWhateverThePhoneAllows() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short), deviceSection = TurnedOffSection)

            onAllNodes(hasRole(Role.Switch)).fetchSemanticsNodes().indices.forEach {
                onAllNodes(hasRole(Role.Switch))[it].assertIsEnabled()
            }
        }

    @Test
    fun theBoundDeviceSectionShowsAboveQuietHours() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short), deviceSection = TurnedOffSection)

            assertTrue(top(hasText("Turned off in Android settings")) < top(hasText("QUIET HOURS")))
        }

    @Test
    fun theQuietHoursRowSaysWhenTheyAreOn() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))
            onNode(hasText("On · 22:00–07:00"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theQuietHoursRowSaysOff() =
        runComposeUiTest {
            val off = NotificationSettingsStates.short.copy(quietHours = NotificationSettingsStates.short.quietHours.copy(enabled = false))
            show(NotificationSettingsStates.loaded(off))
            onNode(hasText("Off"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theQuietHoursSheetSavesTheChosenHours() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short))
            onNode(hasText("Quiet hours") and hasRole(Role.Button)).performClick()
            waitFor(hasText("In your time zone (Europe/Warsaw)."))
            onNode(
                hasText("Nothing is pushed to you from 22:00 to 07:00. Notifications still arrive in the app."),
                useUnmergedTree = true,
            ).assertExists()
            onNode(hasContentDescription("Quiet hours") and hasRole(Role.Switch)).assertIsOn()

            onNode(hasText("Save quiet hours") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("save ${QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(7, 0))}"), events)
        }

    @Test
    fun equalTimesShowTheErrorUnderTheWheels() =
        runComposeUiTest {
            show(NotificationSettingsStates.loaded(NotificationSettingsStates.short).copy(quietHoursSameTimes = true))
            onNode(hasText("Quiet hours") and hasRole(Role.Button)).performClick()
            waitFor(hasText("In your time zone (Europe/Warsaw)."))

            onNode(hasText("From and To can't be the same time."), useUnmergedTree = true).assertExists()
        }

    @Test
    fun aTimeOffTheWheelsStepsGoesToTheNearestStep() {
        assertEquals(23 * 60, wheelMinutes(LocalTime(22, 58)))
        assertEquals(22 * 60 + 5, wheelMinutes(LocalTime(22, 7)))
        assertEquals(0, wheelMinutes(LocalTime(23, 58)))
        assertEquals(7 * 60, wheelMinutes(LocalTime(7, 0)))
    }

    @Test
    fun groupingKeepsTheServersOrderAndPutsAdminAlertsLast() {
        val groups = groupNotificationTypes(NotificationSettingsStates.anna.types)

        assertEquals(listOf("chat", "tasks", null), groups.map { it.moduleKey })
        assertEquals(NotificationSettingsStates.anna.types.toSet(), groups.flatMap { it.types }.toSet())
    }
}

/** A stand-in for the section push binds, as it looks with Android's notifications off. */
private object TurnedOffSection : NotificationsDeviceSection {
    @Composable
    override fun Content() {
        Alert(
            text = "This phone doesn't show NotHomeAlone's notifications.",
            title = "Turned off in Android settings",
            variant = AlertVariant.Warning,
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
        )
    }
}

/** Anna's settings, as on the design's Notifications board. */
internal object NotificationSettingsStates {
    private val loadedAt = Instant.parse("2026-12-16T08:00:00Z")

    private fun type(
        moduleKey: String?,
        name: String,
        labelKey: String,
        push: Boolean = true,
        email: Boolean = false,
    ) = NotificationTypeSetting(
        type = if (moduleKey == null) name else "$moduleKey.$name",
        moduleKey = moduleKey,
        namespace = moduleKey ?: "notifications",
        labelKey = labelKey,
        inApp = true,
        push = push,
        email = email,
        // Chat's types are never emailed, as on the server.
        emailOffered = moduleKey != "chat",
    )

    private val quietHours = QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(7, 0))

    /** In the server's order: the platform's admin alerts first, then each module's. */
    val anna =
        NotificationSettings(
            timeZone = "Europe/Warsaw",
            quietHours = quietHours,
            emailAvailability = EmailAvailability.Available,
            types =
                listOf(
                    type(null, "admin-reset", "types.admin-reset"),
                    type(null, "backup-failed", "types.backup-failed", email = true),
                    type("chat", "mention", "notifications.mention.settingsLabel"),
                    type("chat", "private-message", "notifications.privateMessage.settingsLabel"),
                    type("chat", "room-message", "notifications.roomMessage.settingsLabel", push = false),
                    type("tasks", "task-given", "notifications.taskGiven.settingsLabel"),
                    type("tasks", "task-reminder", "notifications.taskReminder.settingsLabel"),
                ),
        )

    /** One or two of each group, so the whole list fits a test's window. */
    val short =
        NotificationSettings(
            timeZone = "Europe/Warsaw",
            quietHours = quietHours,
            emailAvailability = EmailAvailability.Available,
            types =
                listOf(
                    type(null, "backup-failed", "types.backup-failed", email = true),
                    type("chat", "mention", "notifications.mention.settingsLabel"),
                    type("chat", "room-message", "notifications.roomMessage.settingsLabel", push = false),
                    type("tasks", "task-given", "notifications.taskGiven.settingsLabel"),
                ),
        )

    fun loaded(settings: NotificationSettings) = NotificationSettingsUiState(settings = LoadState.Content(settings, loadedAt))
}
