package com.nothomealone.calendar.ui.event

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.then
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.components.ReminderPicker
import com.nothomealone.calendar.ui.components.ScopeAction
import com.nothomealone.calendar.ui.components.ScopeDialog
import com.nothomealone.calendar.ui.components.categoryName
import com.nothomealone.calendar.view.EARLIEST_BIRTH_YEAR
import com.nothomealone.calendar.view.EVENT_DESCRIPTION_MAX_LENGTH
import com.nothomealone.calendar.view.EVENT_PLACE_MAX_LENGTH
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.PlaceField
import com.nothomealone.calendar.view.PlaceKind
import com.nothomealone.calendar.view.placeField
import com.nothomealone.calendar.view.withCategory
import com.nothomealone.calendar.view.withEventLinkCleared
import com.nothomealone.calendar.view.withParticipant
import com.nothomealone.calendar.view.withPlaceKind
import com.nothomealone.calendar.view.withPlaceLink
import com.nothomealone.calendar.view.withStart
import com.nothomealone.links.ModuleLink
import com.nothomealone.links.ResolvedLink
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.profile.TimeZoneSheet
import com.nothomealone.repeat.RepeatSheet
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_all_day
import com.nothomealone.resources.calendar_form_birth_year
import com.nothomealone.resources.calendar_form_birth_year_hint
import com.nothomealone.resources.calendar_form_birth_year_not_allowed
import com.nothomealone.resources.calendar_form_category
import com.nothomealone.resources.calendar_form_create
import com.nothomealone.resources.calendar_form_description
import com.nothomealone.resources.calendar_form_edit_title
import com.nothomealone.resources.calendar_form_ends_before_start
import com.nothomealone.resources.calendar_form_mobile_discard
import com.nothomealone.resources.calendar_form_mobile_discard_body
import com.nothomealone.resources.calendar_form_mobile_discard_title
import com.nothomealone.resources.calendar_form_mobile_end_time
import com.nothomealone.resources.calendar_form_mobile_ends
import com.nothomealone.resources.calendar_form_mobile_keep_editing
import com.nothomealone.resources.calendar_form_mobile_start_time
import com.nothomealone.resources.calendar_form_mobile_starts
import com.nothomealone.resources.calendar_form_needs_title
import com.nothomealone.resources.calendar_form_new_title
import com.nothomealone.resources.calendar_form_participant_not_allowed
import com.nothomealone.resources.calendar_form_participants
import com.nothomealone.resources.calendar_form_participants_private
import com.nothomealone.resources.calendar_form_place
import com.nothomealone.resources.calendar_form_place_kind
import com.nothomealone.resources.calendar_form_place_kinds_link
import com.nothomealone.resources.calendar_form_place_kinds_text
import com.nothomealone.resources.calendar_form_place_link_clear
import com.nothomealone.resources.calendar_form_place_link_not_available
import com.nothomealone.resources.calendar_form_private
import com.nothomealone.resources.calendar_form_private_hint
import com.nothomealone.resources.calendar_form_repeat_not_on_start
import com.nothomealone.resources.calendar_form_save
import com.nothomealone.resources.calendar_form_save_failed
import com.nothomealone.resources.calendar_form_time_zone
import com.nothomealone.resources.calendar_form_title
import com.nothomealone.resources.calendar_reminders_mine_title
import com.nothomealone.resources.common_repeat_doesnt_repeat
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_repeat
import com.nothomealone.shell.memberColor
import com.nothomealone.shell.placepicker.rememberPlacePicker
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.DateField
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TimeField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 10.7: the event form for [request] in a full-height sheet, [EventFormContent] wired to [viewModel], with the
 * [placePicker] another module offers, if any. It opens as it is composed; a save answers the event the server
 * returned through [onSaved] and closes it, and [onDismiss] follows once the sheet closed, saved or not. The host
 * gives each opening its own [com.nothomealone.shell.OwnViewModelStore], so a form opened again starts afresh.
 */
@Composable
fun EventFormSheet(
    request: EventFormRequest,
    onDismiss: () -> Unit,
    onSaved: (CalendarEvent) -> Unit,
    viewModel: EventFormViewModel = koinViewModel(key = "event-form-$request") { parametersOf(request) },
    placePicker: PlacePickerSlot? = rememberPlacePicker(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val state = rememberBottomSheetState(fullHeight = true)
    val currentOnSaved by rememberUpdatedState(onSaved)
    LaunchedEffect(state) { state.show() }
    LaunchedEffect(viewModel) {
        viewModel.saved.collect { event ->
            currentOnSaved(event)
            state.hide()
        }
    }
    EventFormContent(
        state = state,
        uiState = uiState,
        eventTitle = (request as? EventFormRequest.Edit)?.event?.title.orEmpty(),
        placePicker = placePicker,
        actions =
            EventFormActions(
                onDismiss = onDismiss,
                onDraftChange = viewModel::onDraftChange,
                onPrivateChange = viewModel::onPrivateChange,
                onSave = viewModel::onSave,
                onScopeChosen = viewModel::onScopeChosen,
                onScopeDismissed = viewModel::onScopeDismissed,
                onRemindersChange = viewModel::onRemindersChange,
            ),
    )
}

/** What the event form's controls do. */
class EventFormActions(
    val onDismiss: () -> Unit = {},
    val onDraftChange: (EventDraft.() -> EventDraft) -> Unit = {},
    val onPrivateChange: (Boolean) -> Unit = {},
    val onSave: () -> Unit = {},
    val onScopeChosen: (EventScope) -> Unit = {},
    val onScopeDismissed: () -> Unit = {},
    /** The member's own reminders on a new event, as chosen. */
    val onRemindersChange: (List<ReminderChoice>) -> Unit = {},
)

/**
 * The form as drawn from [uiState], in the sheet [state] moves: the title, then When (All day, Starts and Ends,
 * Repeat), who takes part, a new event's own reminders of the member, the place (written, or picked with the
 * [placePicker] another module offers), the category with a Birthday's year of birth, a timed event's time zone,
 * Private on a new event and the description; "Make the event", or "Save changes", at the foot. Each field shows its
 * error from [EventFormUiState.errors]. Closing with changes asks first; a save of the repeating event [eventTitle]
 * asks its scope ([ScopeDialog]).
 */
@Composable
internal fun EventFormContent(
    state: BottomSheetState,
    uiState: EventFormUiState,
    eventTitle: String,
    actions: EventFormActions,
    placePicker: PlacePickerSlot? = null,
) {
    val scope = rememberCoroutineScope()
    var discarding by remember { mutableStateOf(false) }
    val repeatSheet = rememberBottomSheetState()
    val timeZoneSheet = rememberBottomSheetState(fullHeight = true)
    val draft = uiState.draft
    BottomSheet(
        state = state,
        onDismiss = actions.onDismiss,
        title = stringResource(if (uiState.isNew) Res.string.calendar_form_new_title else Res.string.calendar_form_edit_title),
        dismissable = !uiState.hasChanges,
        onDismissBlocked = { discarding = true },
        footer = {
            Button(
                text = stringResource(if (uiState.isNew) Res.string.calendar_form_create else Res.string.calendar_form_save),
                onClick = actions.onSave,
                loading = uiState.saving,
                modifier = Modifier.fillMaxWidth().testTag("event-form-save"),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            if (uiState.saveFailed) {
                Alert(text = stringResource(Res.string.calendar_form_save_failed), variant = AlertVariant.Danger)
            }
            TitleField(
                initial = draft.title,
                needsTitle = EventFieldError.NeedsTitle in uiState.errors,
                onDraftChange = actions.onDraftChange,
            )
            WhenFields(
                draft = draft,
                errors = uiState.errors,
                onDraftChange = actions.onDraftChange,
                onOpenRepeat = { scope.launch { repeatSheet.show() } },
            )
            ParticipantsField(uiState = uiState, onDraftChange = actions.onDraftChange)
            if (uiState.isNew) {
                // Only the member's own: everyone else taking part gets their own default.
                ReminderPicker(
                    label = stringResource(Res.string.calendar_reminders_mine_title),
                    kind = uiState.reminderKind,
                    chosen = uiState.reminders,
                    onChosenChange = actions.onRemindersChange,
                )
            }
            PlaceFields(uiState = uiState, picker = placePicker, onDraftChange = actions.onDraftChange)
            CategoryField(draft = draft, isNew = uiState.isNew, onDraftChange = actions.onDraftChange)
            if (draft.category == EventCategory.Birthday) {
                BirthYearField(
                    draft = draft,
                    refused = EventFieldError.BirthYearNotAllowed in uiState.errors,
                    onDraftChange = actions.onDraftChange,
                )
            }
            if (!draft.allDay) {
                PickerField(
                    label = stringResource(Res.string.calendar_form_time_zone),
                    value = draft.timeZone,
                    icon = Res.drawable.ic_globe,
                    onClick = { scope.launch { timeZoneSheet.show() } },
                )
            }
            if (uiState.isNew) {
                PrivateField(private = draft.private, onPrivateChange = actions.onPrivateChange)
            }
            DescriptionField(initial = draft.description, onDraftChange = actions.onDraftChange)
        }
    }
    RepeatSheet(
        state = repeatSheet,
        repeat = draft.repeat,
        firstDate = draft.startDate,
        onRepeatChange = { repeat -> actions.onDraftChange { copy(repeat = repeat) } },
        onFirstDate = true,
    )
    TimeZoneSheet(
        state = timeZoneSheet,
        timeZone = draft.timeZone.takeUnless { it == uiState.familyZone },
        familyTimeZone = uiState.familyZone,
        onTimeZoneChosen = { zone -> actions.onDraftChange { copy(timeZone = zone ?: uiState.familyZone) } },
    )
    Dialog(
        visible = discarding,
        title = stringResource(Res.string.calendar_form_mobile_discard_title),
        text = stringResource(Res.string.calendar_form_mobile_discard_body),
        confirm =
            DialogAction(stringResource(Res.string.calendar_form_mobile_discard)) {
                discarding = false
                scope.launch { state.hide() }
            },
        dismiss = DialogAction(stringResource(Res.string.calendar_form_mobile_keep_editing)) { discarding = false },
        destructive = true,
    )
    val asking = uiState.asking
    ScopeDialog(
        visible = asking != null,
        action = ScopeAction.Change,
        eventTitle = eventTitle,
        scopes = asking?.scopes.orEmpty(),
        onConfirm = actions.onScopeChosen,
        onDismiss = actions.onScopeDismissed,
        busy = uiState.saving,
    )
}

/** A text field's typed text, from [initial], sent to the draft through [onText] as it changes. */
@Composable
private fun rememberDraftText(
    initial: String,
    onText: (String) -> Unit,
): TextFieldState {
    val text = rememberTextFieldState(initial)
    val currentOnText by rememberUpdatedState(onText)
    LaunchedEffect(text) { snapshotFlow { text.text.toString() }.collect { currentOnText(it) } }
    return text
}

@Composable
private fun TitleField(
    initial: String,
    needsTitle: Boolean,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { title -> onDraftChange { copy(title = title) } }
    Field(
        label = stringResource(Res.string.calendar_form_title),
        error = if (needsTitle) stringResource(Res.string.calendar_form_needs_title) else null,
    ) { control ->
        Input(
            state = text,
            field = control,
            inputTransformation = InputTransformation.maxLength(EVENT_TITLE_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

/** All day, the start and the end, each a date and, unless all day, a time, then the repeat in words. */
@Composable
private fun WhenFields(
    draft: EventDraft,
    errors: Set<EventFieldError>,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
    onOpenRepeat: () -> Unit,
) {
    Switch(
        checked = draft.allDay,
        onCheckedChange = { allDay -> onDraftChange { copy(allDay = allDay) } },
        label = stringResource(Res.string.calendar_form_all_day),
    )
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
        DateField(
            label = stringResource(Res.string.calendar_form_mobile_starts),
            date = draft.startDate,
            onDateChange = { date -> onDraftChange { withStart(date = date) } },
            modifier = Modifier.weight(DATE_WEIGHT),
        )
        if (!draft.allDay) {
            TimeField(
                label = stringResource(Res.string.calendar_form_mobile_start_time),
                time = draft.startTime,
                onTimeChange = { time -> onDraftChange { withStart(time = time) } },
                modifier = Modifier.weight(1f),
            )
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
        DateField(
            label = stringResource(Res.string.calendar_form_mobile_ends),
            date = draft.endDate,
            onDateChange = { date -> onDraftChange { copy(endDate = date) } },
            modifier = Modifier.weight(DATE_WEIGHT),
            error = if (EventFieldError.EndsBeforeStart in errors) stringResource(Res.string.calendar_form_ends_before_start) else null,
            minDate = draft.startDate,
        )
        if (!draft.allDay) {
            TimeField(
                label = stringResource(Res.string.calendar_form_mobile_end_time),
                time = draft.endTime,
                onTimeChange = { time -> onDraftChange { copy(endTime = time) } },
                modifier = Modifier.weight(1f),
            )
        }
    }
    PickerField(
        label = stringResource(Res.string.common_repeat_label),
        value = draft.repeat?.let { repeatSummaryText(it) } ?: stringResource(Res.string.common_repeat_doesnt_repeat),
        icon = Res.drawable.ic_repeat,
        onClick = onOpenRepeat,
        error = if (EventFieldError.RepeatNotOnStart in errors) stringResource(Res.string.calendar_form_repeat_not_on_start) else null,
    )
}

/** The members who may take part as chips in their colours; on a private event, the member alone. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ParticipantsField(
    uiState: EventFormUiState,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val draft = uiState.draft
    Field(
        label = stringResource(Res.string.calendar_form_participants),
        hint = if (draft.private) stringResource(Res.string.calendar_form_participants_private) else null,
        error =
            if (EventFieldError.ParticipantNotAllowed in uiState.errors) {
                stringResource(Res.string.calendar_form_participant_not_allowed)
            } else {
                null
            },
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            uiState.participants.forEach { participant ->
                val member = uiState.members.find { it.id == participant.memberId }
                Chip(
                    text = participant.displayName,
                    selected = participant.memberId in draft.participantIds,
                    onSelectedChange = { chosen -> onDraftChange { withParticipant(participant.memberId, chosen) } },
                    enabled = !draft.private || participant.memberId == uiState.memberId,
                    leading = {
                        Avatar(
                            name = participant.displayName,
                            color = memberColor(member?.colour),
                            size = AvatarSize.Xs,
                            photoUrl = member?.avatarUrl,
                        )
                    },
                )
            }
        }
    }
}

/**
 * The place: written, or, while another module offers a [picker] of places, picked there, as the member switches
 * ("Place given as"). The event's own link the member can't open, or with no picker to change it, shows as its chip
 * with Clear.
 */
@Composable
private fun PlaceFields(
    uiState: EventFormUiState,
    picker: PlacePickerSlot?,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val draft = uiState.draft
    val shown = draft.placeField(uiState.eventPlaceLink, hasPicker = picker != null)
    val label = stringResource(Res.string.calendar_form_place)
    val error =
        stringResource(Res.string.calendar_form_place_link_not_available).takeIf { EventFieldError.PlaceLinkNotAvailable in uiState.errors }
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        if (picker != null) PlaceKindField(kind = if (shown == PlaceField.Text) PlaceKind.Text else PlaceKind.Link, onDraftChange)
        when (shown) {
            PlaceField.Text -> {
                PlaceTextField(initial = draft.place, error = error, onDraftChange = onDraftChange)
            }

            PlaceField.Picker -> {
                picker?.Picker(
                    label = label,
                    value = draft.placeLink,
                    onChange = { link -> onDraftChange { withPlaceLink(link) } },
                    modifier = Modifier.testTag("event-form-place-picker"),
                    error = error,
                )
            }

            is PlaceField.Kept -> {
                KeptPlace(label, shown.link, error, onClear = { onDraftChange { withEventLinkCleared(hasPicker = picker != null) } })
            }
        }
    }
}

/** "Place given as": Write it, or Family place. */
@Composable
private fun PlaceKindField(
    kind: PlaceKind,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val labels =
        mapOf(
            PlaceKind.Text to stringResource(Res.string.calendar_form_place_kinds_text),
            PlaceKind.Link to stringResource(Res.string.calendar_form_place_kinds_link),
        )
    Field(label = stringResource(Res.string.calendar_form_place_kind)) {
        SegmentedControl(
            options = PlaceKind.entries,
            selected = kind,
            onSelectedChange = { chosen -> onDraftChange { withPlaceKind(chosen) } },
            optionLabel = { labels.getValue(it) },
            modifier = Modifier.fillMaxWidth().testTag("event-form-place-kind"),
        )
    }
}

/** The event's own place link as its chip, which the form doesn't open, with Clear. */
@Composable
private fun KeptPlace(
    label: String,
    link: ResolvedLink,
    error: String?,
    onClear: () -> Unit,
) {
    Field(label = label, error = error) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            ModuleLink(link = link, onOpen = null, modifier = Modifier.weight(1f).testTag("event-form-place-link"))
            Button(
                text = stringResource(Res.string.calendar_form_place_link_clear),
                onClick = onClear,
                variant = ButtonVariant.Ghost,
                modifier = Modifier.testTag("event-form-place-link-clear"),
            )
        }
    }
}

@Composable
private fun PlaceTextField(
    initial: String,
    error: String?,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { place -> onDraftChange { copy(place = place) } }
    Field(label = stringResource(Res.string.calendar_form_place), error = error) { control ->
        Input(
            state = text,
            field = control,
            leadingIcon = Res.drawable.ic_map_pin,
            inputTransformation = InputTransformation.maxLength(EVENT_PLACE_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

/** The categories as chips, scrolling sideways; a new event made a Birthday takes a birthday's day and repeat. */
@Composable
private fun CategoryField(
    draft: EventDraft,
    isNew: Boolean,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    Field(label = stringResource(Res.string.calendar_form_category)) {
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            EventCategory.entries.forEach { category ->
                Chip(
                    text = stringResource(categoryName(category)),
                    selected = category == draft.category,
                    onSelectedChange = { onDraftChange { withCategory(category, isNew) } },
                )
            }
        }
    }
}

/** A Birthday's year of birth, typed: none when empty, else from 1900 to the year it starts. */
@Composable
private fun BirthYearField(
    draft: EventDraft,
    refused: Boolean,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val text = rememberDraftText(draft.birthYear?.toString().orEmpty()) { year -> onDraftChange { copy(birthYear = year.toIntOrNull()) } }
    Field(
        label = stringResource(Res.string.calendar_form_birth_year),
        hint = stringResource(Res.string.calendar_form_birth_year_hint),
        error = if (refused) stringResource(Res.string.calendar_form_birth_year_not_allowed, EARLIEST_BIRTH_YEAR.toString()) else null,
    ) { control ->
        Input(
            state = text,
            field = control,
            inputTransformation = remember { digitsOnly.then(InputTransformation.maxLength(YEAR_LENGTH)) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        )
    }
}

@Composable
private fun PrivateField(
    private: Boolean,
    onPrivateChange: (Boolean) -> Unit,
) {
    Column {
        Switch(checked = private, onCheckedChange = onPrivateChange, label = stringResource(Res.string.calendar_form_private))
        Text(
            text = stringResource(Res.string.calendar_form_private_hint),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

@Composable
private fun DescriptionField(
    initial: String,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    val text = rememberDraftText(initial) { description -> onDraftChange { copy(description = description) } }
    Field(label = stringResource(Res.string.calendar_form_description)) { control ->
        Input(
            state = text,
            field = control,
            singleLine = false,
            inputTransformation = InputTransformation.maxLength(EVENT_DESCRIPTION_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
    }
}

private val digitsOnly = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }

/** A date's share of a row it shares with a time. */
private const val DATE_WEIGHT = 1.6f
private const val YEAR_LENGTH = 4
