package com.nothomealone.location.reminders

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.LocationPlacesRoute
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.places.LINE_SEPARATOR
import com.nothomealone.location.places.drawable
import com.nothomealone.location.places.matchesSearch
import com.nothomealone.location.setup.OwnRemindersSwitchedOn
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.turnOnSlot
import com.nothomealone.location.ui.rememberOfflineStatus
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_phone_family_map_places_and_alerts
import com.nothomealone.resources.location_phone_places_none_yet
import com.nothomealone.resources.location_phone_reminders_add_typed
import com.nothomealone.resources.location_phone_reminders_back_to_map
import com.nothomealone.resources.location_phone_reminders_empty_text
import com.nothomealone.resources.location_phone_reminders_find_or_add
import com.nothomealone.resources.location_phone_reminders_getting
import com.nothomealone.resources.location_phone_reminders_need_location
import com.nothomealone.resources.location_phone_reminders_not_working
import com.nothomealone.resources.location_phone_reminders_only_you
import com.nothomealone.resources.location_phone_reminders_saved
import com.nothomealone.resources.location_phone_reminders_see_what_to_fix
import com.nothomealone.resources.location_phone_reminders_set
import com.nothomealone.resources.location_phone_reminders_stop_working
import com.nothomealone.resources.location_phone_reminders_turn_on_location
import com.nothomealone.resources.location_phone_reminders_wait_for_location
import com.nothomealone.resources.location_phone_reminders_what_to_remember
import com.nothomealone.resources.location_reminders_added
import com.nothomealone.resources.location_reminders_clear
import com.nothomealone.resources.location_reminders_cleared
import com.nothomealone.resources.location_reminders_deleted
import com.nothomealone.resources.location_reminders_empty_title
import com.nothomealone.resources.location_reminders_groups_came
import com.nothomealone.resources.location_reminders_groups_not_working
import com.nothomealone.resources.location_reminders_groups_set
import com.nothomealone.resources.location_reminders_load_failed
import com.nothomealone.resources.location_reminders_load_failed_body
import com.nothomealone.resources.location_reminders_new
import com.nothomealone.resources.location_reminders_new_online
import com.nothomealone.resources.location_reminders_no_places_add
import com.nothomealone.resources.location_reminders_no_places_body
import com.nothomealone.resources.location_reminders_no_places_title
import com.nothomealone.resources.location_reminders_nobody_body
import com.nothomealone.resources.location_reminders_nobody_title
import com.nothomealone.resources.location_reminders_own_location_description
import com.nothomealone.resources.location_reminders_repeats_every_time
import com.nothomealone.resources.location_reminders_undo
import com.nothomealone.resources.location_tabs_reminders
import com.nothomealone.resources.notifications_page_title
import com.nothomealone.settings.NotificationSettingsRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.clockTime
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionAction
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The member's own reminders at a place (docs/location/reminders.md), opened from the map's options:
 * [RemindersContent] wired to its view model. A notification's link opens it with [openedReminderId] in its panel.
 */
@Composable
fun RemindersScreen(
    navigator: ShellNavigator,
    openedReminderId: String? = null,
    viewModel: RemindersViewModel = koinViewModel(key = "location-reminders"),
    turnOnViewModel: TurnOnViewModel = koinViewModel(key = "location-turn-on"),
    phoneSetup: PhoneSetup = koinInject(),
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val snackbar = rememberSnackbarHostState()
    val panels = rememberRemindersPanels(openedReminderId)
    var phone: PhoneReadiness? by remember { mutableStateOf(null) }
    LaunchedEffect(viewModel) { if (openedReminderId != null) viewModel.onOpenedFromLink() }
    // Each time, also back from Android's settings, where the member may have put it right.
    LifecycleResumeEffect(phoneSetup) {
        phone = phoneSetup.read()
        onPauseOrDispose {}
    }
    val turnOnPanel = turnOnSlot(navigator, turnOnViewModel)
    ReminderSavedNotices(navigator, viewModel, panels, snackbar, onAskToTurnOn = turnOnViewModel::ask)
    RemindersNotices(navigator, viewModel, snackbar)
    RemindersContent(
        uiState = uiState,
        form = viewModel.form.form,
        panels = panels,
        phone = phone.takeIf { uiState.canSend },
        now = now,
        snackbar = snackbar,
        turnOnPanel = turnOnPanel,
        offlineStatus = rememberOfflineStatus(uiState.reminders),
        actions =
            RemindersActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onForm = viewModel.form::open,
                onCloseForm = viewModel.form::close,
                onSave = { viewModel.form.onSave(uiState.family) },
                onSaveAndTurnOn = { viewModel.form.onSave(uiState.family, turnOnNow = true) },
                onTurnOnLocation = { reminder -> turnOnViewModel.ask(TurnOnFor.Reminder(reminder.text)) },
                onClear = viewModel::onClear,
                onUseOwnLocation = viewModel::onUseOwnLocation,
                onAddPlace = { navigator.push(LocationNewPlaceRoute()) },
                onPlaces = { navigator.push(LocationPlacesRoute) },
                onNotifications = { navigator.push(NotificationSettingsRoute()) },
                reminder =
                    ReminderActions(
                        onEdit = { viewModel.form.open(ReminderForm(reminder = it)) },
                        onDelete = viewModel::onDelete,
                        onSetAgain = viewModel::onSetAgain,
                        onFix = { reminder, fix ->
                            when (fix) {
                                ReminderFix.AnotherPlace -> {
                                    viewModel.form.open(ReminderForm(reminder = reminder).apply { pickingPlace = true })
                                }

                                ReminderFix.TurnOnLocation -> {
                                    phoneSetup.openLocationSettings()
                                }

                                ReminderFix.AllowLocation -> {
                                    val everyUse = uiState.location != null
                                    navigator.push(LocationSetupRoute(ownReminders = !everyUse, everyUse = everyUse))
                                }

                                ReminderFix.TurnOnOwnLocation -> {
                                    turnOnViewModel.ask(TurnOnFor.Reminder(reminder.text))
                                }

                                ReminderFix.UseOwnLocation -> {
                                    navigator.push(LocationSetupRoute(ownReminders = true, offer = true))
                                }
                            }
                        },
                        onOpenLink = navigator::openLink,
                    ),
            ),
    )
}

/** What a saved form says on [snackbar], or what a reminder about the member leads to instead. */
@Composable
private fun ReminderSavedNotices(
    navigator: ShellNavigator,
    viewModel: RemindersViewModel,
    panels: RemindersPanels,
    snackbar: SnackbarHostState,
    onAskToTurnOn: (TurnOnFor) -> Unit,
) {
    LaunchedEffect(viewModel, snackbar) {
        viewModel.form.saved.collect { saved ->
            panels.close()
            when (val next = saved.next) {
                null -> {
                    val said = if (saved.setNow) Res.string.location_reminders_added else Res.string.location_phone_reminders_saved
                    launch { snackbar.show(getString(said)) }
                }

                ReminderNext.OfferOwnLocation -> {
                    navigator.push(LocationSetupRoute(ownReminders = true, offer = true))
                }

                ReminderNext.AllowLocation -> {
                    navigator.push(LocationSetupRoute(everyUse = true))
                }

                is ReminderNext.TurnOn -> {
                    onAskToTurnOn(next.turnOnFor)
                }
            }
        }
    }
}

/** What the reminders, and the own-location switch wherever it is, say once on [snackbar], and where the switch leads. */
@Composable
internal fun RemindersNotices(
    navigator: ShellNavigator,
    viewModel: RemindersViewModel,
    snackbar: SnackbarHostState,
    switchedOn: OwnRemindersSwitchedOn = koinInject(),
) {
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            when (notice) {
                is RemindersNotice.Deleted -> {
                    val said = getString(Res.string.location_reminders_deleted, notice.reminder.text)
                    launch { if (snackbar.showUndo(said)) viewModel.onRestore(listOf(notice.reminder.id)) }
                }

                is RemindersNotice.Cleared -> {
                    val count = notice.reminderIds.size
                    val said = getPluralString(Res.plurals.location_reminders_cleared, count, count)
                    launch { if (snackbar.showUndo(said)) viewModel.onRestore(notice.reminderIds) }
                }

                RemindersNotice.SetAgain -> {
                    launch { snackbar.show(getString(Res.string.location_reminders_added)) }
                }

                RemindersNotice.OwnLocationOn -> {
                    switchedOn.switchedOn(navigator)
                }

                is RemindersNotice.OwnLocationOff -> {
                    val count = notice.stopping
                    if (count > 0) {
                        launch { snackbar.show(getPluralString(Res.plurals.location_phone_reminders_stop_working, count, count)) }
                    }
                }

                is RemindersNotice.Failed -> {
                    launch { snackbar.show(getString(reminderFailureText(notice.cause))) }
                }
            }
        }
    }
}

/** Shows [said] with Undo; whether the member took it. */
private suspend fun SnackbarHostState.showUndo(said: String): Boolean =
    show(said, getString(Res.string.location_reminders_undo)) == SnackbarResult.ActionPerformed

/** Which of the screen's panels is open: the reminder read, its options, or, with none open, the list's options. */
internal class RemindersPanels(
    /** The reminder a link opened the screen for; null without one. */
    private val linkedId: String?,
    opened: MutableState<String?>,
    options: MutableState<Boolean>,
) {
    var openedId: String? by opened
        private set
    var optionsOpen: Boolean by options
        private set

    val openedFromLink: Boolean get() = openedId != null && openedId == linkedId

    fun open(reminderId: String) {
        openedId = reminderId
        optionsOpen = false
    }

    fun showOptions() {
        optionsOpen = true
    }

    /** From the options back to the reminder they are about. */
    fun closeOptions() {
        optionsOpen = false
    }

    fun close() {
        openedId = null
        optionsOpen = false
    }
}

@Composable
internal fun rememberRemindersPanels(openedReminderId: String? = null): RemindersPanels {
    val opened = rememberSaveable { mutableStateOf(openedReminderId) }
    val options = rememberSaveable { mutableStateOf(false) }
    return remember(openedReminderId, opened, options) { RemindersPanels(openedReminderId, opened, options) }
}

/** What the list's controls do: [RemindersScreen] wires them; tests pass only those they follow. */
internal class RemindersActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** Opens a new reminder's form. */
    val onForm: (ReminderForm) -> Unit = {},
    val onCloseForm: () -> Unit = {},
    val onSave: () -> Unit = {},
    /** "Turn on now" in the form of a reminder about the member, during a pause. */
    val onSaveAndTurnOn: () -> Unit = {},
    /** Asked as for one that waits: turned on for a reminder, location starts with nobody picked to see the member. */
    val onTurnOnLocation: (Reminder) -> Unit = {},
    val onClear: () -> Unit = {},
    val onUseOwnLocation: (Boolean) -> Unit = {},
    val onAddPlace: () -> Unit = {},
    val onPlaces: () -> Unit = {},
    val onNotifications: () -> Unit = {},
    val reminder: ReminderActions = ReminderActions(),
)

/**
 * The reminders as drawn from [uiState]: those that can't work, those set, and those that came. The dock's field finds
 * one by its text and starts a new one from what is typed. [phone] is what this phone allows, null where it can't send.
 * [turnOnPanel] shows in place of any other panel while it asks to turn location on.
 */
@Composable
internal fun RemindersContent(
    uiState: RemindersUiState,
    form: ReminderForm?,
    phone: PhoneReadiness?,
    now: Instant,
    actions: RemindersActions,
    panels: RemindersPanels = rememberRemindersPanels(),
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    timeZone: TimeZone = deviceTimeZone(),
    turnOnPanel: DockPanel? = null,
    /** Takes the status line while the phone is offline ([rememberOfflineStatus]). */
    offlineStatus: ScreenStatus? = null,
) {
    val find = rememberFindText()

    fun openForm(words: String) {
        find.clear()
        actions.onForm(ReminderForm(typed = words))
    }

    fun open(reminderId: String) {
        find.clear()
        panels.open(reminderId)
    }
    val waitingFirst = uiState.waitingForLocation.firstOrNull()
    val fixable = uiState.stoppedByPhone?.takeIf { reminderFix(it, uiState.ownLocationFix, phone) != null }
    ScreenLayout(
        title = stringResource(Res.string.location_tabs_reminders),
        status = offlineStatus ?: remindersStatus(uiState, timeZone),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                nextStep =
                    when {
                        fixable != null -> {
                            DockNextStep(
                                text = stringResource(Res.string.location_phone_reminders_see_what_to_fix),
                                icon = Res.drawable.ic_triangle_alert,
                                onClick = { open(fixable.id) },
                            )
                        }

                        waitingFirst != null && uiState.location?.mayTurnOn == true -> {
                            DockNextStep(
                                text = stringResource(Res.string.location_phone_reminders_turn_on_location),
                                icon = Res.drawable.ic_map_pin,
                                onClick = { actions.onTurnOnLocation(waitingFirst) },
                            )
                        }

                        else -> {
                            null
                        }
                    },
                panel =
                    if (turnOnPanel != null) {
                        turnOnPanel
                    } else if (form != null) {
                        reminderFormPanel(
                            form = form,
                            family = uiState.family,
                            now = now,
                            onSave = actions.onSave,
                            onClose = actions.onCloseForm,
                            location = uiState.location,
                            onTurnOnNow = actions.onSaveAndTurnOn,
                            timeZone = timeZone,
                            onAddPlace = actions.onAddPlace.takeIf { uiState.family.canEdit },
                        )
                    } else {
                        openPanel(uiState, panels, find, phone, now, timeZone, actions, onOpen = ::open, onAdd = ::openForm)
                    },
            ) {
                RemindersRow(
                    uiState = uiState,
                    offline = offlineStatus != null,
                    find = find,
                    actions = actions,
                    onOptions = panels::showOptions,
                    onAdd = ::openForm,
                )
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            RemindersBody(uiState, padding, now, timeZone, onClear = actions.onClear, onOpen = ::open, onOptions = { id ->
                open(id)
                panels.showOptions()
            })
        }
    }
}

/** The panel open while no form is: a reminder's, its options, the list's, or what the field found. */
@Composable
private fun openPanel(
    uiState: RemindersUiState,
    panels: RemindersPanels,
    find: FindText,
    phone: PhoneReadiness?,
    now: Instant,
    timeZone: TimeZone,
    actions: RemindersActions,
    onOpen: (reminderId: String) -> Unit,
    onAdd: (words: String) -> Unit,
): DockPanel? {
    val list = uiState.list
    val openedId = panels.openedId
    val opened = list?.reminders?.find { it.id == openedId }
    return when {
        opened != null && panels.optionsOpen -> {
            reminderOptionsPanel(opened, actions.reminder.closing(panels), onClose = panels::closeOptions)
        }

        opened != null -> {
            reminderPanel(
                reminder = opened,
                family = uiState.family,
                fix = reminderFix(opened, uiState.ownLocationFix, phone),
                now = now,
                timeZone = timeZone,
                busy = uiState.busy,
                actions = actions.reminder,
                onOptions = panels::showOptions,
                onClose = panels::close,
            )
        }

        // Deleted elsewhere, unless a link opened it and the list was loaded before the reminder was set.
        openedId != null -> {
            if (list != null && (uiState.linkChecked || !panels.openedFromLink)) reminderGonePanel(onClose = panels::close) else null
        }

        panels.optionsOpen -> {
            listOptionsPanel(uiState, actions, onClose = panels::close)
        }

        find.open && list != null -> {
            foundPanel(find, list, uiState.family, now, timeZone, onOpen, onAdd)
        }

        else -> {
            null
        }
    }
}

/** These actions from the options over a reminder: an edit's Back returns to the reminder, and a delete closes it too. */
private fun ReminderActions.closing(panels: RemindersPanels) =
    ReminderActions(
        onEdit = {
            panels.closeOptions()
            onEdit(it)
        },
        onDelete = {
            panels.close()
            onDelete(it)
        },
        onSetAgain = onSetAgain,
        onFix = onFix,
        onOpenLink = onOpenLink,
    )

@Composable
private fun listOptionsPanel(
    uiState: RemindersUiState,
    actions: RemindersActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_tabs_reminders)
    return DockPanel(key = "reminders-options", title = title, onClose = onClose) {
        PanelTitle(title, supporting = stringResource(Res.string.location_phone_reminders_only_you))
        if (uiState.offersOwnLocation) {
            val needing = uiState.needingLocation
            val dock = LocalDockState.current
            OwnLocationSwitch(
                uiState = uiState,
                supporting =
                    if (needing > 0) {
                        pluralStringResource(Res.plurals.location_phone_reminders_need_location, needing, needing)
                    } else {
                        stringResource(Res.string.location_reminders_own_location_description)
                    },
                // The snackbar that says what stops, and the steps it may need, show once the panel is gone.
                onUseOwnLocation = { on -> dock.closeThen { actions.onUseOwnLocation(on) } },
            )
        }
        OptionRow(
            text = stringResource(Res.string.location_phone_family_map_places_and_alerts),
            icon = Res.drawable.ic_map_pin,
            onClick = closeThen(actions.onPlaces),
        )
        OptionRow(
            text = stringResource(Res.string.notifications_page_title),
            icon = Res.drawable.ic_bell,
            onClick = closeThen(actions.onNotifications),
        )
    }
}

/** Over the field while the member types: the reminders of that text, then adding one. */
@Composable
private fun foundPanel(
    find: FindText,
    list: ReminderList,
    family: ReminderFamily,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (reminderId: String) -> Unit,
    onAdd: (words: String) -> Unit,
): DockPanel {
    val text = find.text
    val found = list.reminders.filter { matchesSearch(it.text, text) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "reminders-found",
        title = stringResource(Res.string.location_phone_reminders_find_or_add),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        found.forEach { ReminderRow(it, family, now, timeZone, onOpen = { id -> dock.closeThen { onOpen(id) } }) }
        OptionRow(
            text = stringResource(Res.string.location_phone_reminders_add_typed, text),
            icon = Res.drawable.ic_plus,
            onClick = closeThen { onAdd(text) },
        )
    }
}

@Composable
private fun remindersStatus(
    uiState: RemindersUiState,
    timeZone: TimeZone,
): ScreenStatus =
    when (val state = uiState.reminders) {
        LoadState.Loading -> {
            gettingStatus(Res.string.location_phone_reminders_getting)
        }

        is LoadState.Error -> {
            couldNotLoadStatus()
        }

        is LoadState.Content -> {
            val set = state.data.reminders.count { it.group == ReminderGroup.Set }
            val waiting = uiState.waitingForLocation.size
            val stopped = state.data.reminders.count { it.group == ReminderGroup.NotWorking } - waiting
            when {
                state.staleError != null -> {
                    couldNotLoadStatus(asOf = clockTime(state.loadedAt, timeZone))
                }

                state.data.reminders.isEmpty() -> {
                    ScreenStatus(stringResource(Res.string.location_phone_places_none_yet))
                }

                else -> {
                    // What waits for the member's location is said in place of what is set.
                    val firstText =
                        if (waiting > 0) {
                            pluralStringResource(Res.plurals.location_phone_reminders_wait_for_location, waiting, waiting)
                        } else {
                            pluralStringResource(Res.plurals.location_phone_reminders_set, set, set)
                        }
                    val stoppedText = pluralStringResource(Res.plurals.location_phone_reminders_not_working, stopped, stopped)
                    ScreenStatus(if (stopped == 0) firstText else firstText + LINE_SEPARATOR + stoppedText)
                }
            }
        }
    }

/** What an empty list says in place of its rows. */
private enum class NoReminders { NoPlaces, Nobody, None }

/** Why the list is empty; null while it holds reminders, or hasn't loaded. */
private val RemindersUiState.noReminders: NoReminders?
    get() =
        when {
            list?.reminders?.isEmpty() != true -> null
            family.places?.isEmpty() == true -> NoReminders.NoPlaces
            nobody -> NoReminders.Nobody
            else -> NoReminders.None
        }

@Composable
private fun RemindersBody(
    uiState: RemindersUiState,
    padding: PaddingValues,
    now: Instant,
    timeZone: TimeZone,
    onClear: () -> Unit,
    onOpen: (reminderId: String) -> Unit,
    onOptions: (reminderId: String) -> Unit,
) {
    when (val reminders = uiState.reminders) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_bell_plus,
                title = stringResource(Res.string.location_reminders_load_failed),
                text = stringResource(Res.string.location_reminders_load_failed_body),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            val empty = uiState.noReminders
            if (empty != null) {
                NoRemindersMessage(empty, padding)
            } else {
                SectionedList(
                    sections = reminderSections(reminders.data.reminders, onClear.takeUnless { uiState.busy }),
                    keyOf = { it.id },
                    padding = padding,
                ) { ReminderRow(it, uiState.family, now, timeZone, onOpen, onOptions) }
            }
        }
    }
}

@Composable
private fun NoRemindersMessage(
    why: NoReminders,
    padding: PaddingValues,
) {
    val (title, text) =
        when (why) {
            NoReminders.NoPlaces -> Res.string.location_reminders_no_places_title to Res.string.location_reminders_no_places_body
            NoReminders.Nobody -> Res.string.location_reminders_nobody_title to Res.string.location_reminders_nobody_body
            NoReminders.None -> Res.string.location_reminders_empty_title to Res.string.location_phone_reminders_empty_text
        }
    ScreenMessage(
        icon = if (why == NoReminders.NoPlaces) Res.drawable.ic_map_pin else Res.drawable.ic_bell_plus,
        title = stringResource(title),
        text = stringResource(text),
        padding = padding,
    )
}

@Composable
private fun reminderSections(
    reminders: List<Reminder>,
    onClear: (() -> Unit)?,
): List<RowsSection<Reminder>> {
    val clear = stringResource(Res.string.location_reminders_clear)
    return ReminderGroup.entries.map { group ->
        RowsSection(
            key = group.name,
            title =
                stringResource(
                    when (group) {
                        ReminderGroup.NotWorking -> Res.string.location_reminders_groups_not_working
                        ReminderGroup.Set -> Res.string.location_reminders_groups_set
                        ReminderGroup.Came -> Res.string.location_reminders_groups_came
                    },
                ),
            rows = reminders.filter { it.group == group },
            action = onClear?.takeIf { group == ReminderGroup.Came }?.let { SectionAction(clear, it) },
        )
    }
}

/** A reminder in a list: its text over when it comes and why it can't, or when it came, with whether it is linked and repeats. */
@Composable
private fun ReminderRow(
    reminder: Reminder,
    family: ReminderFamily,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (reminderId: String) -> Unit,
    onOptions: ((reminderId: String) -> Unit)? = null,
) {
    val about = family.members.find { it.id == reminder.memberId && it.id != family.meId }
    val lastCame = reminder.lastCameAt?.let { recentTime(it, now, timeZone) }
    val repeats = reminder.repeat == ReminderRepeat.EveryTime
    val cameText = lastCame.takeIf { reminder.group == ReminderGroup.Came }
    val problem = reminderProblemText(reminder, family, now, timeZone)
    ScreenRow(
        title = reminder.text,
        supporting = cameText ?: reminderWhenText(reminder, family),
        detail = problem?.title ?: if (repeats && cameText == null && lastCame != null) everyTimeText(lastCame) else null,
        lead = {
            if (about == null) LeadTile(reminderPlaceIcon(reminder.place, family).drawable) else MemberAvatar(about, AvatarSize.Md)
        },
        trailing = { RowMarks(reminder, repeats, stopped = problem != null) },
        wrap = true,
        onOptions = onOptions?.let { { it(reminder.id) } },
        onClick = { onOpen(reminder.id) },
        modifier = Modifier.testTag("location-reminder-${reminder.id}"),
    )
}

@Composable
private fun RowMarks(
    reminder: Reminder,
    repeats: Boolean,
    stopped: Boolean,
) {
    val quiet = NhaTheme.colors.mutedForeground
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        reminder.link?.let { Icon(Res.drawable.ic_link, moduleLinkLabel(it), size = NhaSpacing.space5, tint = quiet) }
        if (repeats) {
            Icon(
                Res.drawable.ic_repeat,
                stringResource(Res.string.location_reminders_repeats_every_time),
                size = NhaSpacing.space5,
                tint = quiet,
            )
        }
        // Its line says why, so screen readers skip the icon.
        if (stopped) Icon(Res.drawable.ic_triangle_alert, null, size = NhaSpacing.space5, tint = NhaTheme.colors.warningForeground)
    }
}

/** The dock's row: the field that finds and adds, or the one way on where the member can't set any yet. */
@Composable
private fun RemindersRow(
    uiState: RemindersUiState,
    offline: Boolean,
    find: FindText,
    actions: RemindersActions,
    onOptions: () -> Unit,
    onAdd: (words: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val empty = uiState.noReminders
    when {
        uiState.reminders is LoadState.Error -> {
            DockTryAgainRow(onClick = { scope.launch { actions.onRefresh() } })
        }

        empty == NoReminders.NoPlaces && uiState.family.canEdit -> {
            DockButtonRow(
                text = stringResource(Res.string.location_reminders_no_places_add),
                icon = Res.drawable.ic_plus,
                onClick = actions.onAddPlace,
            )
        }

        empty == NoReminders.NoPlaces || empty == NoReminders.Nobody -> {
            DockButtonRow(
                text = stringResource(Res.string.location_phone_reminders_back_to_map),
                icon = Res.drawable.ic_map,
                onClick = actions.onBack,
                main = false,
            )
        }

        else -> {
            val add = stringResource(Res.string.location_reminders_new)
            DockFieldRow(
                state = find.input,
                onFocus = find::reopen,
                placeholder =
                    stringResource(
                        when {
                            offline -> Res.string.location_reminders_new_online
                            empty == NoReminders.None -> Res.string.location_phone_reminders_what_to_remember
                            else -> Res.string.location_phone_reminders_find_or_add
                        },
                    ),
                sendLabel = add,
                onSend = onAdd,
                fullForm = DockAction(add) { onAdd("") },
                onOptions = onOptions,
                enabled = !offline,
                maxLength = REMINDER_TEXT_MAX_LENGTH,
            )
        }
    }
}

/** How many matches show over the field, so "Add …" stays in sight. */
private const val FOUND_SHOWN = 5
