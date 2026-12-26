package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notifications.push.NTFY
import com.nothomealone.notifications.push.PushDeviceActions
import com.nothomealone.notifications.push.PushState
import com.nothomealone.notifications.push.pushOnPhone
import com.nothomealone.platform.JvmDateTimePickers
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Notifications, its types' switches and its quiet hours, on their content with fixed states. */
@OptIn(ExperimentalTestApi::class)
class NotificationSettingsScreenTest {
    private val events = mutableListOf<String>()

    private val actions =
        NotificationSettingsActions(
            onRefresh = { events += "refresh" },
            onInAppChange = { type, inApp -> events += "${type.type} inApp $inApp" },
            onPushChange = { type, push -> events += "${type.type} push $push" },
            onEmailChange = { type, email -> events += "${type.type} email $email" },
            onOpenProfile = { events += "open profile" },
            onSaveQuietHours = { events += "save $it" },
        )

    private val pushActions = PushDeviceActions(onTurnOn = { events += "push on" }, onTurnOff = { events += "push off" })

    @AfterTest
    fun forgetThePick() {
        JvmDateTimePickers.nextTime = null
    }

    private fun ComposeUiTest.show(
        uiState: NotificationSettingsUiState = NotificationSettingsStates.loaded(NotificationSettingsStates.short),
        openQuietHours: Boolean = false,
        push: PushState = PushState.NotAvailable,
    ) {
        setContent {
            NhaTheme {
                NotificationSettingsContent(
                    uiState = uiState,
                    actions = actions,
                    snackbar = rememberSnackbarHostState(),
                    quietHoursOpen = remember { mutableStateOf(openQuietHours) },
                    deviceSection = FixedPhonePush(push, pushActions),
                )
            }
        }
        waitForIdle()
    }

    private fun row(text: String) = hasText(text) and hasRole(Role.Button)

    private fun switch(text: String) = hasText(text) and hasRole(Role.Switch)

    private fun ComposeUiTest.top(text: String): Float = onNode(hasText(text), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top

    private fun ComposeUiTest.waitUntilGone(matcher: SemanticsMatcher) =
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isEmpty() }

    @Test
    fun theTypesAreByModuleWithTheAdminsLastAndSayWhereTheyReach() =
        runComposeUiTest {
            show()

            onNode(hasText("Quiet from 22:00 to 07:00")).assertExists()
            assertTrue(top("Chat") < top("Tasks") && top("Tasks") < top("Account and server"))
            onNode(row("Messages in rooms") and hasText("In the app")).assertExists()
            onNode(row("Tasks given to you") and hasText("In the app and push")).assertExists()
            onNode(row("Backup failed") and hasText("In the app, push and email")).assertExists()
        }

    @Test
    fun aTypeFoundOpensItsSwitchesWhichSaveAtOnce() =
        runComposeUiTest {
            show()

            onNode(hasSetTextAction()).performTextInput("tasks given")
            waitFor(row("Tasks given to you") and hasText("Tasks"))
            onNode(row("Tasks given to you") and hasText("Tasks")).performClick()
            waitFor(hasText("A task was given to you"))
            onNode(switch("Push")).assertIsOn().performClick()
            onNode(switch("Email")).assertIsOff().performClick()

            assertEquals(listOf("tasks.task-given push false", "tasks.task-given email true"), events)
        }

    @Test
    fun chatsTypesHaveNoEmailSwitch() =
        runComposeUiTest {
            show()

            onNode(row("Mentions")).performClick()
            waitFor(switch("Push"))

            onNode(switch("Email")).assertDoesNotExist()
        }

    @Test
    fun withoutAConfirmedEmailTheSwitchSaysWhyAndLeadsToTheProfile() =
        runComposeUiTest {
            val settings = NotificationSettingsStates.short.copy(emailAvailability = EmailAvailability.NoConfirmedEmail)
            show(NotificationSettingsStates.loaded(settings))

            // On, but nothing is emailed until the address is confirmed.
            onNode(row("Backup failed") and hasText("In the app and push")).performClick()
            waitFor(switch("Email"))
            onNode(switch("Confirm your email address to get notifications by email.")).assertIsNotEnabled()
            onNode(row("Go to your profile")).performClick()
            waitForIdle()

            assertEquals(listOf("open profile"), events)
        }

    @Test
    fun withoutAMailServerTheSwitchSaysAnAdminSetsItUp() =
        runComposeUiTest {
            val settings = NotificationSettingsStates.short.copy(emailAvailability = EmailAvailability.EmailNotSet)
            show(NotificationSettingsStates.loaded(settings))

            onNode(row("Backup failed")).performClick()
            waitFor(switch("Email isn't set up on this server. An admin can set it up in Settings › Email."))

            onNode(switch("Email")).assertIsNotEnabled()
            onNode(row("Go to your profile")).assertDoesNotExist()
        }

    @Test
    fun pushFoundWhileOnOpensItsSwitchAndTurnsNothingOff() =
        runComposeUiTest {
            show(push = PushState.Active(distributor = "play", distributors = emptyList()))

            onNode(hasSetTextAction()).performTextInput("push")
            waitFor(row("Push notifications") and hasText("On"))
            onNode(row("Push notifications")).performClick()
            waitFor(hasContentDescription("Close"))
            assertEquals(emptyList(), events)

            onAllNodes(switch("Push notifications")).onLast().performClick()
            assertEquals(listOf("push off"), events)
        }

    @Test
    fun quietHoursSaveThePickedTimesAndAskBeforeChangesGo() =
        runComposeUiTest {
            show(openQuietHours = true)
            waitFor(hasText("In your time zone, Warsaw. You can change it on your profile."))
            JvmDateTimePickers.nextTime = LocalTime(21, 30)
            onNode(row("From")).performClick()
            waitFor(row("From") and hasText("21:30"))

            onNode(row("Save quiet hours")).performClick()
            assertEquals(listOf("save ${QuietHours(enabled = true, from = LocalTime(21, 30), to = LocalTime(7, 0))}"), events)

            onNode(hasContentDescription("Close")).performClick()
            waitFor(row("Discard the changes"))
            onNode(row("Discard the changes")).performClick()
            waitUntilGone(hasText("Quiet every night"))
        }

    @Test
    fun equalTimesSaySo() =
        runComposeUiTest {
            show(
                NotificationSettingsStates.loaded(NotificationSettingsStates.short).copy(quietHoursSameTimes = true),
                openQuietHours = true,
            )

            onNode(hasText("From and To can't be the same time.")).assertExists()
        }

    @Test
    fun pushOnThisPhoneSwitchesOff() =
        runComposeUiTest {
            show(push = PushState.Active(NTFY.packageName, listOf(NTFY)))

            onNode(switch("Push notifications")).assertIsOn().performClick()

            assertEquals(listOf("push off"), events)
        }

    @Test
    fun withPushOffTheStatusSaysSoAndTheRestStillWorks() =
        runComposeUiTest {
            show(push = PushState.TurnedOff)

            onNode(hasText("Push is off on this phone")).assertExists()
            onNode(row("Turn on push here")).performClick()
            onNode(row("Mentions")).performClick()
            waitFor(switch("Push"))
            onNode(switch("Push")).assertIsEnabled()

            assertEquals(listOf("push on"), events)
        }

    @Test
    fun settingsThatDidntLoadCanBeTriedAgain() =
        runComposeUiTest {
            show(NotificationSettingsUiState(settings = LoadState.Error(IllegalStateException())))

            onNode(hasText("Your settings didn't load")).assertExists()
            onNode(row("Try again")).performClick()
            waitForIdle()

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun groupingKeepsTheServersOrderAndPutsAdminAlertsLast() {
        val groups = groupNotificationTypes(NotificationSettingsStates.anna.types)

        assertEquals(listOf("chat", "tasks", null), groups.map { it.moduleKey })
        assertEquals(NotificationSettingsStates.anna.types.toSet(), groups.flatMap { it.types }.toSet())
    }
}

/** This phone's section as push draws it, at a fixed [state]. */
internal class FixedPhonePush(
    private val state: PushState,
    private val actions: PushDeviceActions = PushDeviceActions(),
) : NotificationsDeviceSection {
    @Composable
    override fun phonePush() = pushOnPhone(state, actions)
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

    /** Every type the server has, as an admin with every module gets them. */
    val everyType =
        anna.copy(
            types =
                listOf(
                    type(null, "admin-reset", "types.admin-reset"),
                    type(null, "backup-failed", "types.backup-failed", email = true),
                    type(null, "backups-work-again", "types.backups-work-again"),
                    type(null, "free-space-low", "types.free-space-low"),
                    type(null, "ai-provider-needs-admin", "types.ai-provider-needs-admin"),
                    type(null, "webhook-switched-off", "types.webhook-switched-off"),
                    type(null, "assistant-connected", "types.assistant-connected"),
                    type(null, "connection-message", "types.connection-message"),
                    type("chat", "mention", "notifications.mention.settingsLabel"),
                    type("chat", "private-message", "notifications.privateMessage.settingsLabel"),
                    type("chat", "room-message", "notifications.roomMessage.settingsLabel", push = false),
                    type("chat", "poll-closed", "notifications.pollClosed.settingsLabel"),
                    type("tasks", "task-given", "notifications.taskGiven.settingsLabel"),
                    type("tasks", "task-waiting-for-approval", "notifications.taskWaitingForApproval.settingsLabel"),
                    type("tasks", "task-approved", "notifications.taskApproved.settingsLabel"),
                    type("tasks", "task-sent-back", "notifications.taskSentBack.settingsLabel"),
                    type("tasks", "mentioned", "notifications.mentioned.settingsLabel"),
                    type("tasks", "task-reminder", "notifications.taskReminder.settingsLabel"),
                    type("calendar", "event-reminder", "notifications.eventReminder.settingsLabel"),
                    type("calendar", "birthday-reminder", "notifications.birthdayReminder.settingsLabel"),
                    type("calendar", "mentioned", "notifications.mentioned.settingsLabel"),
                    type("location", "control-handed-over", "notifications.controlHandedOver.settingsLabel"),
                    type("location", "control-taken-back", "notifications.controlTakenBack.settingsLabel"),
                    type("location", "child-location-off", "notifications.childLocationOff.settingsLabel"),
                    type("location", "arrived", "notifications.arrived.settingsLabel"),
                    type("location", "left", "notifications.left.settingsLabel"),
                    type("location", "check-in", "notifications.checkIn.settingsLabel"),
                    type("rewards", "reward-purchase-waiting", "notifications.rewardPurchaseWaiting.settingsLabel"),
                    type("rewards", "purchase-given", "notifications.purchaseGiven.settingsLabel"),
                    type("rewards", "purchase-turned-down", "notifications.purchaseTurnedDown.settingsLabel"),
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
