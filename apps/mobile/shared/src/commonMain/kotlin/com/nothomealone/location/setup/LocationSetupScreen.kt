package com.nothomealone.location.setup

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.connections.offerFailureText
import com.nothomealone.location.connections.offerLearnText
import com.nothomealone.location.connections.offeredToText
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.reminders.reminderFailureText
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.turnon.TurnOnActions
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.WhoWillSeeRows
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_medium
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_footprints
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_connections_know_allow
import com.nothomealone.resources.location_connections_know_offer_also_not_sharing
import com.nothomealone.resources.location_connections_know_offer_also_not_sharing_body
import com.nothomealone.resources.location_connections_know_offer_in_sight
import com.nothomealone.resources.location_connections_know_offer_in_sight_body
import com.nothomealone.resources.location_connections_know_offer_newest_only
import com.nothomealone.resources.location_connections_know_offer_newest_only_body
import com.nothomealone.resources.location_connections_know_title
import com.nothomealone.resources.location_phone_reminders_turn_on_location
import com.nothomealone.resources.location_phone_setup_activity_lead
import com.nothomealone.resources.location_phone_setup_activity_not_needed_body
import com.nothomealone.resources.location_phone_setup_activity_not_needed_title
import com.nothomealone.resources.location_phone_setup_activity_title
import com.nothomealone.resources.location_phone_setup_background_choose_title
import com.nothomealone.resources.location_phone_setup_background_title
import com.nothomealone.resources.location_phone_setup_background_without_title
import com.nothomealone.resources.location_phone_setup_battery_lead
import com.nothomealone.resources.location_phone_setup_battery_optimisation_hint
import com.nothomealone.resources.location_phone_setup_battery_optimisation_title
import com.nothomealone.resources.location_phone_setup_battery_title
import com.nothomealone.resources.location_phone_setup_battery_unused_hint
import com.nothomealone.resources.location_phone_setup_battery_unused_title
import com.nothomealone.resources.location_phone_setup_connections_battery_lead
import com.nothomealone.resources.location_phone_setup_connections_not_needed_body
import com.nothomealone.resources.location_phone_setup_continue
import com.nothomealone.resources.location_phone_setup_done
import com.nothomealone.resources.location_phone_setup_later
import com.nothomealone.resources.location_phone_setup_location_children_body
import com.nothomealone.resources.location_phone_setup_location_children_title
import com.nothomealone.resources.location_phone_setup_location_choose_body
import com.nothomealone.resources.location_phone_setup_location_choose_title
import com.nothomealone.resources.location_phone_setup_location_in_sight_title
import com.nothomealone.resources.location_phone_setup_location_parents_body
import com.nothomealone.resources.location_phone_setup_location_parents_title
import com.nothomealone.resources.location_phone_setup_location_pause_body
import com.nothomealone.resources.location_phone_setup_location_pause_title
import com.nothomealone.resources.location_phone_setup_location_title
import com.nothomealone.resources.location_phone_setup_maker_lead
import com.nothomealone.resources.location_phone_setup_maker_title
import com.nothomealone.resources.location_phone_setup_no_thanks
import com.nothomealone.resources.location_phone_setup_not_now
import com.nothomealone.resources.location_phone_setup_open
import com.nothomealone.resources.location_phone_setup_own_reminders_battery_lead
import com.nothomealone.resources.location_phone_setup_own_reminders_not_needed_body
import com.nothomealone.resources.location_phone_setup_own_reminders_title
import com.nothomealone.resources.location_phone_setup_skip
import com.nothomealone.resources.location_phone_setup_step_of
import com.nothomealone.resources.location_phone_setup_step_of_optional
import com.nothomealone.resources.location_phone_turn_on_asks_next_title
import com.nothomealone.resources.location_phone_turn_on_battery_lead
import com.nothomealone.resources.location_phone_turn_on_not_needed_body
import com.nothomealone.resources.location_phone_turn_on_reminder_set
import com.nothomealone.resources.location_reminders_offer_description
import com.nothomealone.resources.location_reminders_offer_in_sight_title
import com.nothomealone.resources.location_reminders_offer_needed_body
import com.nothomealone.resources.location_reminders_offer_needed_title
import com.nothomealone.resources.location_reminders_offer_newest_body
import com.nothomealone.resources.location_reminders_offer_newest_title
import com.nothomealone.resources.location_reminders_offer_nobody_body
import com.nothomealone.resources.location_reminders_offer_nobody_title
import com.nothomealone.resources.location_reminders_offer_use
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * The steps that let the phone send its location in the background, for [purpose]: pushed when sharing goes on, for
 * the member's own reminders, or for what connections know. The member changes settings away from the app, so the screen reads the phone again each time it comes back; once the steps are over it goes back.
 */
@Composable
fun LocationSetupScreen(
    navigator: ShellNavigator,
    purpose: SetupPurpose = SetupPurpose.Sharing,
    /** What location is turned on for, with [SetupPurpose.TurnOn]. */
    turnOnFor: TurnOnFor? = null,
    viewModel: LocationSetupViewModel = koinViewModel { parametersOf(purpose, turnOnFor) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val over = uiState.step == null
    LaunchedEffect(over) { if (over) navigator.back() }
    val snackbar = rememberSnackbarHostState()
    LaunchedEffect(uiState.failure) { uiState.failure?.let { snackbar.show(getString(failureTextOf(it, uiState))) } }
    LifecycleResumeEffect(viewModel) {
        viewModel.recheck()
        onPauseOrDispose {}
    }
    LocationSetupContent(
        uiState = uiState,
        actions =
            LocationSetupActions(
                onBack = navigator::back,
                onContinue = viewModel::onContinue,
                onLater = viewModel::onLater,
                onOpenBatteryOptimisation = viewModel::onOpenBatteryOptimisation,
                onOpenUnusedAppRestrictions = viewModel::onOpenUnusedAppRestrictions,
                onOpen = viewModel::onOpen,
                turnOn =
                    TurnOnActions(
                        onRetry = viewModel::onRetryTurnOn,
                        onPick = viewModel::onPickWhoWillSee,
                        onChoosePeople = viewModel::onChoosePeople,
                    ),
            ),
        snackbar = snackbar,
    )
}

/** Why a yes to the offer couldn't be saved. */
private fun failureTextOf(
    failure: Exception,
    uiState: LocationSetupUiState,
): StringResource =
    when (uiState.purpose.use) {
        SetupUse.Connections -> offerFailureText(failure, uiState.connections)
        SetupUse.EveryUse -> failureText(failure)
        else -> reminderFailureText(failure)
    }

/** What the steps' buttons and rows do: [LocationSetupScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class LocationSetupActions(
    val onBack: () -> Unit = {},
    val onContinue: () -> Unit = {},
    val onLater: () -> Unit = {},
    val onOpenBatteryOptimisation: () -> Unit = {},
    val onOpenUnusedAppRestrictions: () -> Unit = {},
    val onOpen: (MakerSetting) -> Unit = {},
    /** Who will see the member, in the step that turns location on. */
    val turnOn: TurnOnActions = TurnOnActions(),
)

/** The step of [uiState]: how far the member is, what it is for, what to do and what happens without it. */
@Composable
internal fun LocationSetupContent(
    uiState: LocationSetupUiState,
    actions: LocationSetupActions,
    modifier: Modifier = Modifier,
    snackbar: SnackbarHostState? = null,
) {
    val step = uiState.step ?: return
    val use = uiState.purpose.use
    val offer = uiState.purpose.offer && step == SetupStep.Location
    // An offer on a phone that lacks nothing is a question, not a step.
    val onlyOffer = offer && uiState.count == 1
    val optional = step == SetupStep.PhysicalActivity
    val stepOf = if (optional) Res.string.location_phone_setup_step_of_optional else Res.string.location_phone_setup_step_of
    ScreenLayout(
        title = titleOf(step, uiState.phone.maker, use),
        status = if (onlyOffer) null else ScreenStatus(stringResource(stepOf, uiState.number, uiState.count)),
        onBack = actions.onBack,
        modifier = modifier,
        dock = { state ->
            Dock(state = state, snackbar = snackbar) {
                DockButtonRow(
                    text = stringResource(if (offer) yesTo(use) else Res.string.location_phone_setup_continue),
                    onClick = actions.onContinue,
                    // Nobody says yes to what isn't told yet.
                    enabled = !offer || uiState.saysWhatYesMeans,
                    busy = uiState.busy,
                    choices =
                        listOfNotNull(
                            wayOutOf(step, uiState.childWithoutControl)?.let { DockChoice(stringResource(it), actions.onLater) },
                        ),
                )
            }
        },
    ) { padding ->
        // Each step starts at its top.
        key(step) {
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                if (!onlyOffer) Meter(part = uiState.number, all = uiState.count)
                when (step) {
                    SetupStep.Location -> {
                        uiState.words.disclosureFor(use)?.let { PanelText(stringResource(it), prominent = true) }
                        when (use) {
                            SetupUse.Sharing -> LocationStep(uiState.childWithoutControl, uiState.words)
                            SetupUse.OwnReminders -> OwnRemindersStep(offer, uiState.words)
                            SetupUse.Connections -> ConnectionsStep(uiState.connections, uiState.words.connectionsLead.takeUnless { offer })
                            SetupUse.EveryUse -> EveryUseStep(uiState, actions.turnOn)
                        }
                    }

                    SetupStep.Background -> {
                        BackgroundStep(uiState.backgroundOption, use, uiState.words)
                    }

                    SetupStep.Battery -> {
                        BatteryStep(uiState.atStart, uiState.phone, use, actions)
                    }

                    SetupStep.Maker -> {
                        uiState.phone.maker?.let { MakerStep(it, actions.onOpen) }
                    }

                    SetupStep.PhysicalActivity -> {
                        PhysicalActivityStep(use)
                    }
                }
            }
        }
    }
}

@Composable
private fun titleOf(
    step: SetupStep,
    maker: PhoneMaker?,
    use: SetupUse,
): String =
    when (step) {
        SetupStep.Location -> {
            stringResource(
                when (use) {
                    SetupUse.Sharing -> Res.string.location_phone_setup_location_title
                    SetupUse.OwnReminders -> Res.string.location_phone_setup_own_reminders_title
                    SetupUse.Connections -> Res.string.location_connections_know_title
                    SetupUse.EveryUse -> Res.string.location_phone_reminders_turn_on_location
                },
            )
        }

        SetupStep.Background -> {
            stringResource(Res.string.location_phone_setup_background_title)
        }

        SetupStep.Battery -> {
            stringResource(Res.string.location_phone_setup_battery_title)
        }

        SetupStep.Maker -> {
            stringResource(Res.string.location_phone_setup_maker_title, maker?.displayName.orEmpty())
        }

        SetupStep.PhysicalActivity -> {
            stringResource(Res.string.location_phone_setup_activity_title)
        }
    }

/**
 * The disclosure before the platform first asks for location. The one switch turns every use on, so it always comes with
 * it, also where the platform itself doesn't want it yet.
 */
private fun SetupWords.disclosureFor(use: SetupUse): StringResource? =
    locationDisclosure ?: backgroundDisclosure.takeIf { use == SetupUse.EveryUse }

/** Whether the offer shown says all that a yes to it covers. */
private val LocationSetupUiState.saysWhatYesMeans: Boolean
    get() =
        when (purpose.use) {
            SetupUse.Connections -> connections != null
            SetupUse.EveryUse -> turnOn?.whoWillSee != null
            else -> true
        }

/** The words of the yes to an offer of [use]; sharing is never offered here, as its switch is in Your location. */
private fun yesTo(use: SetupUse): StringResource =
    when (use) {
        SetupUse.Connections -> Res.string.location_connections_know_allow
        SetupUse.EveryUse -> Res.string.location_phone_setup_continue
        else -> Res.string.location_reminders_offer_use
    }

/** The words of a step's way out; null where there is none, as a Child without control can't put location off. */
private fun wayOutOf(
    step: SetupStep,
    childWithoutControl: Boolean,
): StringResource? =
    when (step) {
        SetupStep.Location -> Res.string.location_phone_setup_not_now.takeUnless { childWithoutControl }
        SetupStep.Background -> Res.string.location_phone_setup_no_thanks
        SetupStep.Battery, SetupStep.Maker -> Res.string.location_phone_setup_later
        SetupStep.PhysicalActivity -> Res.string.location_phone_setup_skip
    }

/** A row that explains. */
@Composable
private fun PointRow(
    icon: DrawableResource,
    title: String,
    text: String,
) {
    ScreenRow(title = title, supporting = text, lead = { LeadTile(icon) }, wrap = true)
}

/** A row for a setting to change: Open where a tap opens it ([onOpen]), Done once it is changed. */
@Composable
private fun SettingRow(
    icon: DrawableResource,
    title: String,
    text: String?,
    done: Boolean = false,
    onOpen: (() -> Unit)? = null,
) {
    val open = onOpen.takeUnless { done }
    ScreenRow(
        title = title,
        supporting = text,
        value =
            when {
                done -> stringResource(Res.string.location_phone_setup_done)
                open != null -> stringResource(Res.string.location_phone_setup_open)
                else -> null
            },
        lead = { LeadTile(if (done) Res.drawable.ic_check else icon) },
        trailing = if (open != null) ({ RowArrow() }) else null,
        wrap = true,
        onClick = open,
    )
}

/** Why the app needs location; a Child without control is told their Parents see them. */
@Composable
private fun LocationStep(
    childWithoutControl: Boolean,
    words: SetupWords,
) {
    PanelText(stringResource(words.locationLead))
    if (childWithoutControl) {
        PointRow(
            Res.drawable.ic_users,
            stringResource(Res.string.location_phone_setup_location_parents_title),
            stringResource(Res.string.location_phone_setup_location_parents_body),
        )
        PointRow(
            Res.drawable.ic_lock,
            stringResource(Res.string.location_phone_setup_location_children_title),
            stringResource(Res.string.location_phone_setup_location_children_body),
        )
    } else {
        PointRow(
            Res.drawable.ic_users,
            stringResource(Res.string.location_phone_setup_location_choose_title),
            stringResource(Res.string.location_phone_setup_location_choose_body),
        )
        PointRow(
            Res.drawable.ic_pause,
            stringResource(Res.string.location_phone_setup_location_pause_title),
            stringResource(Res.string.location_phone_setup_location_pause_body),
        )
    }
    PointRow(
        Res.drawable.ic_bell,
        stringResource(Res.string.location_phone_setup_location_in_sight_title),
        stringResource(words.locationInSight),
    )
}

/** Why the member's own reminders need location and what becomes of it; [offered], it comes before anything is used. */
@Composable
private fun OwnRemindersStep(
    offered: Boolean,
    words: SetupWords,
) {
    PanelText(
        stringResource(
            if (offered) Res.string.location_reminders_offer_description else words.ownRemindersLead,
        ),
    )
    PointRow(
        Res.drawable.ic_eye_off,
        stringResource(Res.string.location_reminders_offer_nobody_title),
        stringResource(Res.string.location_reminders_offer_nobody_body),
    )
    PointRow(
        Res.drawable.ic_map_pin,
        stringResource(Res.string.location_reminders_offer_newest_title),
        stringResource(Res.string.location_reminders_offer_newest_body),
    )
    PointRow(
        Res.drawable.ic_battery_medium,
        stringResource(Res.string.location_reminders_offer_needed_title),
        stringResource(Res.string.location_reminders_offer_needed_body),
    )
    PointRow(
        Res.drawable.ic_bell,
        stringResource(Res.string.location_reminders_offer_in_sight_title),
        stringResource(words.ownRemindersInSight),
    )
}

/**
 * Who would know which places the member is at, and what becomes of their location: the same four facts as in the web's
 * offer. The [lead] says that the phone asks next, where that isn't an offer first.
 */
@Composable
private fun ConnectionsStep(
    choice: ConnectionsChoice?,
    lead: StringResource?,
) {
    lead?.let { PanelText(stringResource(it)) }
    if (choice == null) {
        PartLoading()
        return
    }
    PointRow(Res.drawable.ic_plug, offeredToText(choice), offerLearnText(choice))
    PointRow(
        Res.drawable.ic_eye_off,
        stringResource(Res.string.location_connections_know_offer_also_not_sharing),
        stringResource(Res.string.location_connections_know_offer_also_not_sharing_body),
    )
    PointRow(
        Res.drawable.ic_map_pin,
        stringResource(Res.string.location_connections_know_offer_newest_only),
        stringResource(Res.string.location_connections_know_offer_newest_only_body),
    )
    PointRow(
        Res.drawable.ic_bell,
        stringResource(Res.string.location_connections_know_offer_in_sight),
        stringResource(Res.string.location_connections_know_offer_in_sight_body),
    )
}

/** For a reminder which one waits, then who will see the member, where that is asked, and that the platform asks next. */
@Composable
private fun EveryUseStep(
    uiState: LocationSetupUiState,
    actions: TurnOnActions,
) {
    val turnOn = uiState.turnOn
    (turnOn?.turnOnFor as? TurnOnFor.Reminder)?.let {
        PointRow(Res.drawable.ic_bell_plus, it.text, stringResource(Res.string.location_phone_turn_on_reminder_set))
    }
    if (turnOn != null) WhoWillSeeRows(turnOn, deviceTimeZone(), actions)
    if (!uiState.phone.location) {
        PointRow(
            Res.drawable.ic_smartphone,
            stringResource(Res.string.location_phone_turn_on_asks_next_title),
            stringResource(uiState.words.asksNext),
        )
    }
}

/**
 * What location is used for with the app closed, then the setting to choose as the platform names it ([option]), or as
 * the app does where it doesn't say, and what the platform can't do.
 */
@Composable
private fun BackgroundStep(
    option: String?,
    use: SetupUse,
    words: SetupWords,
) {
    PanelText(stringResource(words.backgroundDisclosure))
    PointRow(
        Res.drawable.ic_smartphone,
        stringResource(
            Res.string.location_phone_setup_background_choose_title,
            option ?: stringResource(words.backgroundOption),
        ),
        stringResource(words.backgroundChoose),
    )
    PointRow(
        Res.drawable.ic_circle_alert,
        stringResource(Res.string.location_phone_setup_background_without_title),
        stringResource(
            when (use) {
                SetupUse.Sharing -> words.withoutBackground
                SetupUse.OwnReminders -> words.ownRemindersWithoutBackground
                SetupUse.Connections -> words.connectionsWithoutBackground
                SetupUse.EveryUse -> words.everyUseWithoutBackground
            },
        ),
    )
    words.backgroundLimits.forEach { PointRow(it.icon, stringResource(it.title), stringResource(it.body)) }
}

/**
 * Battery optimisation, and "Pause app activity if unused" on Android 12 and newer: each that was on [atStart], Done
 * once it is off [now].
 */
@Composable
private fun BatteryStep(
    atStart: PhoneReadiness,
    now: PhoneReadiness,
    use: SetupUse,
    actions: LocationSetupActions,
) {
    PanelText(
        stringResource(
            when (use) {
                SetupUse.Sharing -> Res.string.location_phone_setup_battery_lead
                SetupUse.OwnReminders -> Res.string.location_phone_setup_own_reminders_battery_lead
                SetupUse.Connections -> Res.string.location_phone_setup_connections_battery_lead
                SetupUse.EveryUse -> Res.string.location_phone_turn_on_battery_lead
            },
        ),
    )
    if (atStart.batteryOptimised) {
        SettingRow(
            icon = Res.drawable.ic_battery_medium,
            title = stringResource(Res.string.location_phone_setup_battery_optimisation_title),
            text = if (now.batteryOptimised) stringResource(Res.string.location_phone_setup_battery_optimisation_hint) else null,
            done = !now.batteryOptimised,
            onOpen = actions.onOpenBatteryOptimisation,
        )
    }
    if (atStart.unusedAppRestrictions) {
        SettingRow(
            icon = Res.drawable.ic_smartphone,
            title = stringResource(Res.string.location_phone_setup_battery_unused_title),
            text = stringResource(Res.string.location_phone_setup_battery_unused_hint),
            done = !now.unusedAppRestrictions,
            onOpen = actions.onOpenUnusedAppRestrictions,
        )
    }
}

/** The [maker]'s checklist: a row opens its screen where the app can. The phone never says what was changed there. */
@Composable
private fun MakerStep(
    maker: PhoneMaker,
    onOpen: (MakerSetting) -> Unit,
) {
    PanelText(stringResource(Res.string.location_phone_setup_maker_lead, maker.displayName))
    maker.checklist.forEach { setting ->
        val texts = makerSettingTexts.getValue(setting)
        SettingRow(
            icon = texts.icon,
            title = stringResource(texts.title),
            text = stringResource(texts.hint),
            onOpen = if (setting.opens) ({ onOpen(setting) }) else null,
        )
    }
}

/** "Physical activity", in the `play` build only. */
@Composable
private fun PhysicalActivityStep(use: SetupUse) {
    PanelText(stringResource(Res.string.location_phone_setup_activity_lead))
    PointRow(
        Res.drawable.ic_footprints,
        stringResource(Res.string.location_phone_setup_activity_not_needed_title),
        stringResource(
            when (use) {
                SetupUse.Sharing -> Res.string.location_phone_setup_activity_not_needed_body
                SetupUse.OwnReminders -> Res.string.location_phone_setup_own_reminders_not_needed_body
                SetupUse.Connections -> Res.string.location_phone_setup_connections_not_needed_body
                SetupUse.EveryUse -> Res.string.location_phone_turn_on_not_needed_body
            },
        ),
    )
}
