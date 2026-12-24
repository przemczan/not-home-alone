package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.data.CalendarCommentsSource
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventPanelsState
import com.nothomealone.calendar.ui.event.EventViewModel
import com.nothomealone.calendar.ui.event.eventFormPanel
import com.nothomealone.calendar.ui.event.openedEventPanel
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.di.AppScope
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone

/**
 * The panels of [event] over the real calendar, on its view models over [repository], as the member of
 * [permissions], or its form, or a new event's, for a [form] given; [state] says which is open, [closed] how often
 * the last closed.
 */
internal class EventPanelHost(
    val event: CalendarEvent = CalendarFixture.swimming,
    val permissions: CalendarPermissions = CalendarFixture.editor,
    val repository: FakeCalendarRepository = CalendarFixture.repository(event),
    private val router: ItemActionRouter = fakeItemActionRouter(chatOn = false),
    private val navigator: ShellNavigator = NoNavigation,
    form: EventFormRequest? = null,
    private val placePicker: PlacePickerSlot? = null,
    private val shownZone: TimeZone = CalendarStates.zone,
) {
    val state =
        EventPanelsState(ViewTarget.Event(event.id, event.occurrence).takeUnless { form is EventFormRequest.New }, form)

    /** What the form saved. */
    val saved = mutableListOf<CalendarEvent>()
    val deleted = mutableListOf<String>()
    val openedPlaces = mutableListOf<String>()
    var closed = 0
        private set

    private val maps =
        object : MapsLauncher {
            override fun openPlace(place: String): Boolean = openedPlaces.add(place)
        }

    @Composable
    fun Content() {
        val snackbar = rememberSnackbarHostState()
        CalendarContent(
            uiState = CalendarStates.state(CalendarView.Agenda, date = CalendarStates.today, permissions = permissions),
            now = CalendarFixture.NOW,
            actions = CalendarActions(),
            snackbar = snackbar,
            eventPanel = {
                val viewModel =
                    remember {
                        EventViewModel(
                            event.id,
                            event.occurrence,
                            repository,
                            FakeMembersRepository(),
                            flowOf(permissions),
                            maps,
                            AppScope(),
                        )
                    }
                val comments = remember { commentsViewModel() }
                val form = state.form
                if (form != null) {
                    eventFormPanel(
                        request = form,
                        shownZone = shownZone,
                        snackbar = snackbar,
                        onClose = {
                            state.closeForm()
                            if (state.opened == null) closed++
                        },
                        onSaved = {
                            saved += it
                            state.showSaved(it)
                        },
                        viewModel = remember(form) { CalendarFixture.formViewModel(form, repository, permissions) },
                        placePicker = placePicker,
                    )
                } else if (state.opened == null) {
                    null
                } else {
                    openedEventPanel(
                        state = state,
                        viewModel = viewModel,
                        comments = { comments },
                        shownZone = shownZone,
                        navigator = navigator,
                        snackbar = snackbar,
                        onDeleted = { deleted += it.title },
                        onAllClosed = { closed++ },
                        itemActionRouter = router,
                        clock = CalendarFixture.clock,
                    )
                }
            },
        )
    }

    private fun commentsViewModel(): CommentsViewModel {
        val source =
            CalendarCommentsSource(event.id, event.occurrence, repository, FakeMembersRepository(), MutableStateFlow(permissions))
        return CommentsViewModel(source, FakeMembersRepository(), MutableStateFlow(signedIn()))
    }

    private fun signedIn() =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.example")),
            member =
                SignedInMember(
                    id = checkNotNull(permissions.memberId),
                    displayName = "Viewer",
                    isAdmin = permissions.isAdmin,
                    role = checkNotNull(permissions.role),
                ),
            family = Family(name = null),
        )
}

/** Draws [host] and waits for its event or form. */
@OptIn(ExperimentalTestApi::class)
internal fun ComposeUiTest.show(host: EventPanelHost) {
    setContent { CalendarStates.Host { host.Content() } }
    waitFor(hasText("Edit the event") or hasText("Comments", substring = true) or hasTestTag("event-form-save"))
    waitForIdle()
}

@OptIn(ExperimentalTestApi::class)
internal fun ComposeUiTest.openEventOptions() {
    onNodeWithContentDescription("More options").performClick()
    waitForIdle()
}
