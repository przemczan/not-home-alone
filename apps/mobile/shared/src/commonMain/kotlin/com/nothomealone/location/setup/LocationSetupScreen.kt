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
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_medium
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_footprints
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_phone_setup_activity_lead
import com.nothomealone.resources.location_phone_setup_activity_not_needed_body
import com.nothomealone.resources.location_phone_setup_activity_not_needed_title
import com.nothomealone.resources.location_phone_setup_activity_title
import com.nothomealone.resources.location_phone_setup_background_allow_all_the_time
import com.nothomealone.resources.location_phone_setup_background_choose_body
import com.nothomealone.resources.location_phone_setup_background_choose_title
import com.nothomealone.resources.location_phone_setup_background_disclosure
import com.nothomealone.resources.location_phone_setup_background_title
import com.nothomealone.resources.location_phone_setup_background_without_body
import com.nothomealone.resources.location_phone_setup_background_without_title
import com.nothomealone.resources.location_phone_setup_battery_lead
import com.nothomealone.resources.location_phone_setup_battery_optimisation_hint
import com.nothomealone.resources.location_phone_setup_battery_optimisation_title
import com.nothomealone.resources.location_phone_setup_battery_title
import com.nothomealone.resources.location_phone_setup_battery_unused_hint
import com.nothomealone.resources.location_phone_setup_battery_unused_title
import com.nothomealone.resources.location_phone_setup_continue
import com.nothomealone.resources.location_phone_setup_done
import com.nothomealone.resources.location_phone_setup_later
import com.nothomealone.resources.location_phone_setup_location_children_body
import com.nothomealone.resources.location_phone_setup_location_children_title
import com.nothomealone.resources.location_phone_setup_location_choose_body
import com.nothomealone.resources.location_phone_setup_location_choose_title
import com.nothomealone.resources.location_phone_setup_location_in_sight_body
import com.nothomealone.resources.location_phone_setup_location_in_sight_title
import com.nothomealone.resources.location_phone_setup_location_lead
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
import com.nothomealone.resources.location_phone_setup_skip
import com.nothomealone.resources.location_phone_setup_step_of
import com.nothomealone.resources.location_phone_setup_step_of_optional
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The steps that let the phone share in the background, pushed when sharing goes on. The member changes settings away
 * from the app, so the screen reads the phone again each time it comes back; once the steps are over it goes back.
 */
@Composable
fun LocationSetupScreen(
    navigator: ShellNavigator,
    viewModel: LocationSetupViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val over = uiState.step == null
    LaunchedEffect(over) { if (over) navigator.back() }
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
            ),
    )
}

/** What the steps' buttons and rows do: [LocationSetupScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class LocationSetupActions(
    val onBack: () -> Unit = {},
    val onContinue: () -> Unit = {},
    val onLater: () -> Unit = {},
    val onOpenBatteryOptimisation: () -> Unit = {},
    val onOpenUnusedAppRestrictions: () -> Unit = {},
    val onOpen: (MakerSetting) -> Unit = {},
)

/** The step of [uiState]: how far the member is, what it is for, what to do and what happens without it. */
@Composable
internal fun LocationSetupContent(
    uiState: LocationSetupUiState,
    actions: LocationSetupActions,
    modifier: Modifier = Modifier,
) {
    val step = uiState.step ?: return
    val optional = step == SetupStep.PhysicalActivity
    val stepOf = if (optional) Res.string.location_phone_setup_step_of_optional else Res.string.location_phone_setup_step_of
    ScreenLayout(
        title = titleOf(step, uiState.phone.maker),
        status = ScreenStatus(stringResource(stepOf, uiState.number, uiState.count)),
        onBack = actions.onBack,
        modifier = modifier,
        dock = { state ->
            Dock(state = state) {
                DockButtonRow(
                    text = stringResource(Res.string.location_phone_setup_continue),
                    onClick = actions.onContinue,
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
                Meter(part = uiState.number, all = uiState.count)
                when (step) {
                    SetupStep.Location -> LocationStep(uiState.childWithoutControl)
                    SetupStep.Background -> BackgroundStep(uiState.backgroundOption)
                    SetupStep.Battery -> BatteryStep(atStart = uiState.atStart, now = uiState.phone, actions = actions)
                    SetupStep.Maker -> uiState.phone.maker?.let { MakerStep(it, actions.onOpen) }
                    SetupStep.PhysicalActivity -> PhysicalActivityStep()
                }
            }
        }
    }
}

@Composable
private fun titleOf(
    step: SetupStep,
    maker: PhoneMaker?,
): String =
    when (step) {
        SetupStep.Location -> stringResource(Res.string.location_phone_setup_location_title)
        SetupStep.Background -> stringResource(Res.string.location_phone_setup_background_title)
        SetupStep.Battery -> stringResource(Res.string.location_phone_setup_battery_title)
        SetupStep.Maker -> stringResource(Res.string.location_phone_setup_maker_title, maker?.displayName.orEmpty())
        SetupStep.PhysicalActivity -> stringResource(Res.string.location_phone_setup_activity_title)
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
        trailing = if (open != null) ({ ListRowChevron() }) else null,
        wrap = true,
        onClick = open,
    )
}

/** Why the app needs location; a Child without control is told their Parents see them. */
@Composable
private fun LocationStep(childWithoutControl: Boolean) {
    PanelText(stringResource(Res.string.location_phone_setup_location_lead))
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
        stringResource(Res.string.location_phone_setup_location_in_sight_body),
    )
}

/**
 * Google Play's prominent disclosure word for word (docs/location/play-submission.md#the-disclosure-screen), then the
 * setting to choose as Android names it ([option]), or as the app does where Android doesn't say.
 */
@Composable
private fun BackgroundStep(option: String?) {
    PanelText(stringResource(Res.string.location_phone_setup_background_disclosure))
    PointRow(
        Res.drawable.ic_smartphone,
        stringResource(
            Res.string.location_phone_setup_background_choose_title,
            option ?: stringResource(Res.string.location_phone_setup_background_allow_all_the_time),
        ),
        stringResource(Res.string.location_phone_setup_background_choose_body),
    )
    PointRow(
        Res.drawable.ic_circle_alert,
        stringResource(Res.string.location_phone_setup_background_without_title),
        stringResource(Res.string.location_phone_setup_background_without_body),
    )
}

/**
 * Battery optimisation, and "Pause app activity if unused" on Android 12 and newer: each that was on [atStart], Done
 * once it is off [now].
 */
@Composable
private fun BatteryStep(
    atStart: PhoneReadiness,
    now: PhoneReadiness,
    actions: LocationSetupActions,
) {
    PanelText(stringResource(Res.string.location_phone_setup_battery_lead))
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
private fun PhysicalActivityStep() {
    PanelText(stringResource(Res.string.location_phone_setup_activity_lead))
    PointRow(
        Res.drawable.ic_footprints,
        stringResource(Res.string.location_phone_setup_activity_not_needed_title),
        stringResource(Res.string.location_phone_setup_activity_not_needed_body),
    )
}
