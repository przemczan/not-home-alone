package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.shell.OwnViewModelStore
import com.nothomealone.shell.ShellNavigator
import kotlinx.datetime.TimeZone

/** Which of a screen's event sheets is open: an event's (design 10.6), the form's (10.7), or neither. */
@Stable
class EventSheetsState(
    opened: ViewTarget.Event? = null,
) {
    var opened: ViewTarget.Event? by mutableStateOf(opened)
        private set
    var form: EventFormRequest? by mutableStateOf(null)
        private set

    /** Opens [event]'s sheet. */
    fun open(event: ViewTarget.Event) {
        opened = event
    }

    /** Opens the form for [request]. */
    fun startForm(request: EventFormRequest) {
        form = request
    }

    internal fun closeSheet() {
        opened = null
    }

    internal fun edit(event: CalendarEvent) {
        opened = null
        form = EventFormRequest.Edit(event)
    }

    internal fun closeForm() {
        form = null
    }

    internal fun showSaved(event: CalendarEvent) {
        opened = ViewTarget.Event(event.id, event.occurrence)
    }
}

/**
 * The sheets' state, the event open saved, so its sheet is open again when the member comes back from its
 * comments. The form isn't, as nothing is pushed over it.
 */
@Composable
fun rememberEventSheetsState(opened: ViewTarget.Event? = null): EventSheetsState =
    rememberSaveable(saver = EventSheetsSaver) { EventSheetsState(opened) }

/** The event open, as its id and occurrence key, "" for none: an occurrence key is never empty. */
private val EventSheetsSaver: Saver<EventSheetsState, List<String>> =
    Saver(
        save = { state -> state.opened?.let { listOf(it.eventId, it.occurrence.orEmpty()) } ?: emptyList() },
        restore = { saved ->
            EventSheetsState(
                saved.takeIf { it.size == 2 }?.let { (eventId, occurrence) ->
                    ViewTarget.Event(eventId, occurrence.ifEmpty { null })
                },
            )
        },
    )

/**
 * The event sheets a screen opens through [state]: an event's sheet, whose Edit opens the form and whose Comments
 * answer the occurrence through [onOpenComments], for the screen to push its thread; a save opens the sheet again
 * on the event saved. Each sheet's view models go with it, so opening one again starts afresh.
 * [onAllClosed] follows once the last of them closed.
 */
@Composable
fun EventSheets(
    state: EventSheetsState,
    shownZone: TimeZone,
    navigator: ShellNavigator,
    onOpenComments: (ViewTarget.Event) -> Unit,
    onAllClosed: () -> Unit = {},
) {
    state.opened?.let { opened ->
        key(opened) {
            OwnViewModelStore {
                EventSheet(
                    eventId = opened.eventId,
                    occurrence = opened.occurrence,
                    shownZone = shownZone,
                    navigator = navigator,
                    onDismiss = {
                        state.closeSheet()
                        onAllClosed()
                    },
                    onEdit = state::edit,
                    onOpenComments = { onOpenComments(opened) },
                )
            }
        }
    }
    state.form?.let { request ->
        key(request) {
            OwnViewModelStore {
                EventFormSheet(
                    request = request,
                    onDismiss = {
                        state.closeForm()
                        if (state.opened == null) onAllClosed()
                    },
                    onSaved = state::showSaved,
                )
            }
        }
    }
}
