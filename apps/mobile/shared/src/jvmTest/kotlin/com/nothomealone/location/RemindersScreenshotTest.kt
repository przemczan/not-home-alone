package com.nothomealone.location

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ResolvedLink
import com.nothomealone.location.data.OwnLocationBlock
import com.nothomealone.location.data.OwnLocationForReminders
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.data.ReminderMoment
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.reminders.ReminderFamily
import com.nothomealone.location.reminders.ReminderForm
import com.nothomealone.location.reminders.RemindersActions
import com.nothomealone.location.reminders.RemindersContent
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.annaOff
import com.nothomealone.location.reminders.annaPaused
import com.nothomealone.location.reminders.annasLocation
import com.nothomealone.location.reminders.buyMilk
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours

/**
 * The member's reminders at a place (docs/location/design/reminders.html), in light and dark, on a 360 × 780 dp phone,
 * as `screenshots/screens/<name>-<light|dark>.png`: the list in the states it can be in, a reminder open, and the form.
 */
@OptIn(ExperimentalTestApi::class)
class RemindersScreenshotTest {
    private class Scene(
        val uiState: RemindersUiState,
        val form: () -> ReminderForm? = { null },
        val phone: PhoneReadiness? = PhoneReadiness(),
        val offline: Boolean = false,
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val family =
        ReminderFamily(
            meId = LocationStates.anna.id,
            canEdit = true,
            places = LocationStates.places,
            onMap = LocationStates.atSchool,
            members = LocationStates.family,
            yourLocation = annasLocation(),
        )

    private val batteries =
        buyMilk.copy(
            id = "r2",
            text = "Buy batteries",
            place = ReminderPlace.AnyOfKind(PlaceIcon.Shopping),
            group = ReminderGroup.NotWorking,
            notWorking = ReminderNotWorking(ReminderProblem.PhoneLocationOff, pausedUntil = null),
        )

    /** Those of the design: two that can't work, those set, about her and about others, and one that came. */
    private val reminders =
        listOf(
            batteries,
            buyMilk.copy(
                id = "r3",
                text = "Ask Tomek for the cake tin",
                memberId = LocationStates.tomek.id,
                group = ReminderGroup.NotWorking,
                notWorking = ReminderNotWorking(ReminderProblem.PersonPaused, pausedUntil = LocationStates.NOW + 2.hours),
            ),
            buyMilk,
            buyMilk.copy(
                id = "r4",
                text = "Wrap the presents before the grandparents come over in the evening",
                link = ResolvedLink.Available("tasks", "t1", "Wrap the presents", "/tasks/t1"),
            ),
            buyMilk.copy(
                id = "r5",
                text = "Ask Ola about the lunch box",
                memberId = LocationStates.ola.id,
                moment = ReminderMoment.Leave,
                place = ReminderPlace.Saved(LocationStates.SCHOOL_ID),
                repeat = ReminderRepeat.EveryTime,
                lastCameAt = LocationStates.NOW - 1.days,
            ),
            buyMilk.copy(
                id = "r6",
                text = "Take the laundry out",
                group = ReminderGroup.Came,
                lastCameAt = LocationStates.NOW - 3.days,
            ),
        )

    private fun state(
        reminders: List<Reminder> = this.reminders,
        family: ReminderFamily = this.family,
        ownLocation: OwnLocationForReminders = OwnLocationForReminders(on = true, blockedBy = null),
    ) = RemindersUiState(
        reminders = LoadState.Content(ReminderList(reminders, ownLocation), LocationStates.LOADED_AT),
        family = family,
        canSend = true,
        linkChecked = true,
    )

    private fun ComposeUiTest.open(reminderId: String) {
        onNode(hasTestTag("location-reminder-$reminderId")).performClick()
        waitForIdle()
    }

    /** Anna's one location switch isn't on: her own reminders wait. */
    private fun waiting(yourLocation: YourSharing): RemindersUiState {
        val why = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, yourLocation.pausedUntil)
        return state(
            reminders =
                listOf(
                    batteries.copy(notWorking = why),
                    buyMilk.copy(group = ReminderGroup.NotWorking, notWorking = why),
                    reminders.first { it.id == "r5" },
                ),
            family = family.copy(yourLocation = yourLocation),
        )
    }

    private fun aboutAnna() = ReminderForm(typed = "Buy batteries").apply { place = batteries.place }

    private val viewOnly = OwnLocationForReminders(on = false, blockedBy = OwnLocationBlock.ViewOnly)

    private val scenes: Map<String, Scene> =
        mapOf(
            "location-reminders" to Scene(state()),
            "location-reminders-text-200" to Scene(state(), fontScale = 2f),
            "location-reminders-offline" to Scene(state(), offline = true),
            "location-reminders-loading" to Scene(RemindersUiState()),
            "location-reminders-error" to Scene(RemindersUiState(LoadState.Error(IllegalStateException("offline")))),
            "location-reminders-empty" to Scene(state(emptyList())),
            "location-reminders-no-places" to Scene(state(emptyList(), family.copy(places = emptyList()))),
            "location-reminders-nobody" to
                Scene(state(emptyList(), family.copy(canEdit = false, onMap = listOf(LocationStates.you)), viewOnly)),
            "location-reminders-options" to
                Scene(state()) { onNode(hasContentDescription("More options")).performClick() },
            "location-reminders-finding" to Scene(state()) { onNode(hasSetTextAction()).performTextInput("la") },
            "location-reminder" to Scene(state()) { open("r5") },
            "location-reminder-not-working" to Scene(state(), phone = PhoneReadiness(locationOn = false)) { open("r2") },
            "location-reminder-options" to
                Scene(state()) {
                    open("r1")
                    onNode(hasContentDescription("More options")).performClick()
                },
            "location-reminder-form" to Scene(state(), form = { ReminderForm(reminder = reminders.first { it.id == "r4" }) }),
            "location-reminder-form-text-200" to
                Scene(state(), form = { ReminderForm(reminder = reminders.first { it.id == "r5" }) }, fontScale = 2f),
            "location-reminders-switch-off" to Scene(waiting(annaOff)),
            "location-reminders-switch-paused" to Scene(waiting(annaPaused)),
            "location-reminder-form-switch-off" to Scene(waiting(annaOff), form = ::aboutAnna),
            "location-reminder-form-switch-paused" to Scene(waiting(annaPaused), form = ::aboutAnna),
            "location-reminder-form-place" to
                Scene(state(), form = { ReminderForm(reminder = buyMilk).apply { pickingPlace = true } }),
        )

    @Test
    fun remindersLookAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                val form = scene.form()
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        // The loading spinner never rests.
                        if (scene.uiState.reminders == LoadState.Loading) mainClock.autoAdvance = false
                        setContent {
                            LocationHost(mode) {
                                WithFontScale(scene.fontScale) {
                                    RemindersContent(
                                        uiState = scene.uiState,
                                        form = form,
                                        phone = scene.phone,
                                        now = LocationStates.NOW,
                                        actions = RemindersActions(),
                                        timeZone = TimeZone.UTC,
                                        offlineStatus = if (scene.offline) offlineStatus(asOf = "14:02") else null,
                                    )
                                }
                            }
                        }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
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
    }
}
