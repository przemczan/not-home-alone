package com.nothomealone.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.data.CalendarCommentsSource
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarEventChanges
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.event.EventFormActions
import com.nothomealone.calendar.ui.event.EventFormContent
import com.nothomealone.calendar.ui.event.EventFormUiState
import com.nothomealone.calendar.ui.event.EventSheetActions
import com.nothomealone.calendar.ui.event.EventSheetContent
import com.nothomealone.calendar.ui.event.EventUiState
import com.nothomealone.calendar.ui.event.ScopeQuestion
import com.nothomealone.calendar.ui.event.rememberEventItemActions
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.PlaceKind
import com.nothomealone.calendar.view.eventDraftOf
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.withPlaceKind
import com.nothomealone.calendar.view.withPlaceLink
import com.nothomealone.clickOnUiThread
import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentsScreen
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LinkedModule
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.links.ResolvedLink
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.location_name
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * An event (design 10.6) with its overflow holding Send to chat, its place as a link to a family place, the member's reminders and the sheet that changes them, its Comments row and the
 * thread it pushes, the event form (10.7) with
 * its reminders field and a family place picked, and the scope a change of a repeating event asks (10.8) in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`,
 * with [CalendarFixture]'s family and events.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventScreenshotTest {
    @BeforeTest
    fun setMain() {
        // The comments' view model loads at once on the test's thread, so the picture shows them as loaded.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Ice skating on Sunday 20 December from 11:00 to 13:00, Anna, Jan and Ola taking part, as the design has it. */
    private val iceSkating: EventDraft =
        newEventDraft(CalendarFixture.NOW, CalendarFixture.FAMILY_ZONE, NewEventStart(LocalDateTime(2026, 12, 20, 11, 0)))
            .copy(title = "Ice skating", endTime = LocalTime(13, 0), participantIds = listOf("m1", "m3", "m4"), place = "Hala Orbita")

    private fun form(
        draft: EventDraft,
        isNew: Boolean,
        asking: ScopeQuestion? = null,
        reminders: List<ReminderChoice> = emptyList(),
    ): EventFormUiState =
        EventFormUiState(
            draft = draft,
            isNew = isNew,
            asking = asking,
            participants = CalendarFixture.participants,
            members = CalendarFixture.members,
            memberId = CalendarFixture.editor.memberId,
            familyZone = CalendarFixture.FAMILY_ZONE,
            reminders = reminders,
        )

    private val swimmingDraft = eventDraftOf(CalendarFixture.swimming, CalendarFixture.FAMILY_ZONE)

    /** Swimming at School, a family place, as a link to it. */
    private val swimmingAtSchool: CalendarEvent =
        CalendarFixture.swimming.copy(
            place = "",
            placeLink = ResolvedLink.Available("location", "p-school", "School", "/location/places/p-school"),
        )

    /** A picker of places as another module offers one: the field with the place picked. */
    private val placePicker =
        object : PlacePickerSlot {
            override val needs: ModulePermission = ModulePermission.View

            @Composable
            override fun Picker(
                label: String,
                value: StoredLink?,
                onChange: (StoredLink?) -> Unit,
                modifier: Modifier,
                error: String?,
            ) {
                PickerField(
                    label = label,
                    value = "School",
                    icon = Res.drawable.ic_map_pin,
                    onClick = {},
                    modifier = modifier,
                    error = error,
                )
            }
        }

    /** Location as a link to one of its items names it. */
    private val linkedModules = mapOf("location" to LinkedModule(Res.string.location_name, Res.drawable.ic_map_pin))

    /** Swimming's sheet, or [event]'s; with [sendToChat], chat offers Send to chat on it. */
    @Composable
    private fun eventScene(
        sendToChat: Boolean = false,
        event: CalendarEvent = CalendarFixture.swimming,
    ) {
        val snackbar = rememberSnackbarHostState()
        val zone = TimeZone.of(CalendarFixture.FAMILY_ZONE)
        val router = remember { fakeItemActionRouter(chatOn = sendToChat) }
        EventSheetContent(
            itemActions = rememberEventItemActions(event, zone, NoNavigation, snackbar, router),
            snackbar = snackbar,
            state = rememberBottomSheetState(BottomSheetValue.Expanded),
            uiState =
                EventUiState(
                    event = LoadState.Content(event, FakeCalendarRepository.LOADED_AT),
                    members = CalendarFixture.members,
                    permissions = CalendarFixture.editor,
                    reminders = LoadState.Content(FakeCalendarRepository.DEFAULT_REMINDERS, FakeCalendarRepository.LOADED_AT),
                    commentCount = 2,
                ),
            shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
            actions = EventSheetActions(),
        )
    }

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "10.6-event" to { eventScene() },
            // The overflow with Share and, as chat is on, Send to chat.
            "10.6-event-menu" to { eventScene(sendToChat = true) },
            // Change on My reminders: the default the member gets, to change up to three.
            "10.6-event-my-reminders" to { eventScene() },
            // Scrolled to the foot of the sheet: Comments, with how many.
            "10.6-event-comments-row" to { eventScene() },
            // Its place one of the family's, as a link that opens it on the map.
            "10.6-event-place-link" to
                { CompositionLocalProvider(LocalLinkedModules provides linkedModules) { eventScene(event = swimmingAtSchool) } },
            // Comments pushes the occurrence's thread, as a task's (9.6).
            "10.6-event-comments" to { comments() },
            // Anna takes part, so her default for a timed event, 1 hour before, is chosen to start with.
            "10.7-event-form" to { formScene(form(iceSkating, isNew = true, reminders = listOf(ReminderChoice.Timed(60)))) },
            // Scrolled to My reminders, the field that sums them up.
            "10.7-event-form-reminders" to { formScene(form(iceSkating, isNew = true, reminders = listOf(ReminderChoice.Timed(60)))) },
            // Where another module offers its places, the place given as a family place, picked.
            "10.7-event-form-family-place" to {
                val draft = iceSkating.withPlaceKind(PlaceKind.Link).withPlaceLink(StoredLink("location", "p-school"))
                formScene(form(draft, isNew = true, reminders = listOf(ReminderChoice.Timed(60))), placePicker = placePicker)
            },
            "10.7-event-form-edit-repeat" to { formScene(form(swimmingDraft, isNew = false), eventTitle = "Swimming") },
            "10.8-scope" to {
                val changed = swimmingDraft.copy(startTime = LocalTime(17, 0), endTime = LocalTime(18, 0))
                val asking = ScopeQuestion(CalendarEventChanges(start = "2026-12-22T17:00", end = "2026-12-22T18:00"), EventScope.entries)
                formScene(form(changed, isNew = false, asking = asking), eventTitle = "Swimming")
            },
        )

    /** What a scene does once shown, as a tap that opens a sheet. */
    private val acts: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "10.6-event-menu" to {
                onNode(hasTestTag("event-more")).performClick()
                waitFor(hasText("Send to chat"))
            },
            "10.6-event-my-reminders" to {
                clickOnUiThread(hasTestTag("my-reminders-change"))
                waitFor(hasText("Change my reminders"))
            },
            "10.6-event-comments-row" to { onNode(hasTestTag("event-comments")).performScrollTo() },
            "10.7-event-form-reminders" to { onNode(hasText("1 hour before")).performScrollTo() },
            "10.7-event-form-family-place" to { onNode(hasTestTag("event-form-place-picker")).performScrollTo() },
        )

    /**
     * Swimming's comments as Anna, a Parent: Tomek asks, mentioning her, and she answers. Ola, a Child, may take
     * part, so Anna may mention her.
     */
    @Composable
    private fun comments() {
        val viewModel =
            remember {
                val repository =
                    CalendarFixture.repository().apply {
                        commentsState.value =
                            LoadState.Content(
                                listOf(
                                    Comment(
                                        "c1",
                                        "m2",
                                        "${mentionToken("m1")} can you take Ola? I'm at work until 17:00.",
                                        Instant.parse("2026-12-21T08:12:00Z"),
                                    ),
                                    Comment("c2", "m1", "Yes, I'll bring her goggles too.", Instant.parse("2026-12-21T08:40:00Z")),
                                ),
                                FakeCalendarRepository.LOADED_AT,
                            )
                    }
                val swimming = CalendarFixture.swimming
                val source =
                    CalendarCommentsSource(
                        swimming.id,
                        swimming.occurrence,
                        repository,
                        FakeMembersRepository(),
                        MutableStateFlow(CalendarFixture.editor),
                    )
                CommentsViewModel(source, FakeMembersRepository(), MutableStateFlow(signedIn))
            }
        CommentsScreen(
            title = CalendarFixture.swimming.title,
            viewModel = viewModel,
            onBack = {},
            timeZone = CalendarStates.zone,
            clock = CalendarFixture.clock,
        )
    }

    private val signedIn =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.nowak.family")),
            member = SignedInMember("m1", "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal"),
            family = Family(name = "Nowakowie"),
        )

    @Composable
    private fun formScene(
        uiState: EventFormUiState,
        eventTitle: String = "",
        placePicker: PlacePickerSlot? = null,
    ) {
        EventFormContent(
            state = rememberBottomSheetState(BottomSheetValue.Expanded, fullHeight = true),
            uiState = uiState,
            eventTitle = eventTitle,
            actions = EventFormActions(),
            placePicker = placePicker,
        )
    }

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene() }
                            }
                        }
                        waitForIdle()
                        acts[key]?.invoke(this)
                        waitForIdle()
                        // A sheet and a dialog are popups, roots of their own over the screen's: the last root shows all.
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
    }
}
