package com.nothomealone.calendar.ui.event

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_add
import com.nothomealone.resources.calendar_birthdays_screen_save
import com.nothomealone.resources.calendar_form_create
import com.nothomealone.resources.calendar_form_edit_title
import com.nothomealone.resources.calendar_form_new_title
import com.nothomealone.resources.calendar_form_panel_save
import com.nothomealone.resources.calendar_form_save_failed
import com.nothomealone.shell.placepicker.rememberPlacePicker
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** What the event form picks in a panel of its own over the form, which Back returns to. */
internal enum class EventPicker { Starts, Ends, Reminders, Place, Repeat, TimeZone }

/** The fields that wait under "Add more" and open in the form itself; the others open their picker. */
internal enum class EventExtra { Description, Category, Private }

/**
 * What the form's panel holds apart from the draft. It lives outside the panel's content, which is another one while
 * a picker is open: the texts as typed, the fields added, the picker open and how far the form is scrolled.
 */
@Stable
internal class EventFormFields(
    opened: EventDraft,
    isNew: Boolean,
    /** The zone the screen under the form shows times in. */
    val shownZone: String,
) {
    val openedCategory = opened.category

    /** "Add birthday": only whose it is, when, and the year of birth. The rest is a birthday's own, to change later. */
    val onlyBirthday = isNew && openedCategory == EventCategory.Birthday
    val title = TextFieldState(opened.title)
    val description = TextFieldState(opened.description)
    val birthYear = TextFieldState(opened.birthYear?.toString().orEmpty())
    val scroll = ScrollState(0)
    var picker: EventPicker? by mutableStateOf(null)
        private set
    var added: Set<EventExtra> by mutableStateOf(if (opened.description.isEmpty()) emptySet() else setOf(EventExtra.Description))
        private set

    /** The name of the place picked now, as its link only has its id. */
    var placeName: String? by mutableStateOf(null)

    /** The field that takes the focus as the form shows: a new event's name, or the description just added. */
    var focusesTitle by mutableStateOf(isNew && opened.title.isEmpty())
        private set
    var focusesDescription by mutableStateOf(false)
        private set

    fun open(picker: EventPicker) {
        this.picker = picker
        // Back from a picker, the keyboard stays away.
        focusesTitle = false
        focusesDescription = false
    }

    fun closePicker() {
        picker = null
    }

    fun add(extra: EventExtra) {
        added = added + extra
        focusesDescription = extra == EventExtra.Description
    }

    /** [draft] with the texts as typed. */
    fun writeTo(draft: EventDraft): EventDraft =
        draft.copy(
            title = title.text.toString(),
            description = description.text.toString(),
            birthYear = birthYear.text.toString().toIntOrNull(),
        )
}

/**
 * The event form for [request] in the dock's panel: the name, when it is, who takes part and a new
 * event's own reminders of the member, then the rest under "Add more" until it is set. A day, a repeat, a place, the
 * reminders and a time zone are picked in panels over it, which keep the draft; with changes it asks before it closes.
 * A save of a repeating event asks which ones it is for, on the days of [shownZone]. The event the server
 * returned goes to [onSaved], and a save that failed says so on [snackbar] and keeps the form.
 */
@Composable
internal fun eventFormPanel(
    request: EventFormRequest,
    shownZone: TimeZone,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    onSaved: (CalendarEvent) -> Unit,
    viewModel: EventFormViewModel =
        koinViewModel(viewModelStoreOwner = rememberOwnViewModelStoreOwner(request)) { parametersOf(request) },
    placePicker: PlacePickerSlot? = rememberPlacePicker(),
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val fields = remember(viewModel) { EventFormFields(viewModel.uiState.value.draft, viewModel.uiState.value.isNew, shownZone.id) }
    val currentOnSaved by rememberUpdatedState(onSaved)
    LaunchedEffect(viewModel) { viewModel.saved.collect { currentOnSaved(it) } }
    LaunchedEffect(viewModel, fields) {
        snapshotFlow { Triple(fields.title.text.toString(), fields.description.text.toString(), fields.birthYear.text.toString()) }
            .collect { viewModel.onDraftChange { fields.writeTo(this) } }
    }
    LaunchedEffect(uiState.saveFailed) {
        if (uiState.saveFailed) snackbar.show(getString(Res.string.calendar_form_save_failed))
    }

    val asking = uiState.asking
    if (asking != null && request is EventFormRequest.Edit) {
        return scopePanel(
            action = ScopeAction.Change,
            event = request.event,
            shownZone = shownZone,
            scopes = asking.scopes,
            onConfirm = viewModel::onScopeChosen,
            onClose = viewModel::onScopeDismissed,
            busy = uiState.saving,
        )
    }
    fields.picker?.let { return eventPickerPanel(it, fields, uiState, viewModel, placePicker) }
    val (title, save) =
        when {
            fields.onlyBirthday -> Res.string.calendar_birthdays_add to Res.string.calendar_birthdays_screen_save
            uiState.isNew -> Res.string.calendar_form_new_title to Res.string.calendar_form_create
            else -> Res.string.calendar_form_edit_title to Res.string.calendar_form_panel_save
        }
    return DockPanel(
        key = "event-form",
        title = stringResource(title),
        onClose = onClose,
        hasUnsavedChanges = uiState.hasChanges,
        scroll = fields.scroll,
        row = {
            DockButtonRow(
                text = stringResource(save),
                onClick = {
                    // What was typed last may not have reached the draft yet.
                    viewModel.onDraftChange { fields.writeTo(this) }
                    viewModel.onSave()
                },
                busy = uiState.saving,
                modifier = Modifier.testTag("event-form-save"),
            )
        },
    ) {
        EventFormFieldsContent(fields, uiState, viewModel)
    }
}
