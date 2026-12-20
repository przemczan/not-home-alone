package com.nothomealone.location.setup

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_battery_charging
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_footprints
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_radar
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_phone_setup_activity_lead
import com.nothomealone.resources.location_phone_setup_activity_not_needed_body
import com.nothomealone.resources.location_phone_setup_activity_not_needed_title
import com.nothomealone.resources.location_phone_setup_activity_title
import com.nothomealone.resources.location_phone_setup_background_allow_all_the_time
import com.nothomealone.resources.location_phone_setup_background_choose
import com.nothomealone.resources.location_phone_setup_background_disclosure
import com.nothomealone.resources.location_phone_setup_background_title
import com.nothomealone.resources.location_phone_setup_background_without_body
import com.nothomealone.resources.location_phone_setup_background_without_title
import com.nothomealone.resources.location_phone_setup_battery_done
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
import com.nothomealone.resources.location_phone_setup_optional
import com.nothomealone.resources.location_phone_setup_skip
import com.nothomealone.resources.location_phone_setup_step_of
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Design 6.1 to 6.4: the steps that let the phone share in the background, pushed when sharing goes on. The member
 * changes settings away from the app, so the screen reads the phone again each time it comes back; once the steps
 * are over it goes back.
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
        actions = LocationSetupActions(onContinue = viewModel::onContinue, onLater = viewModel::onLater, onOpen = viewModel::onOpen),
    )
}

/** What the steps' buttons do: [LocationSetupScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class LocationSetupActions(
    val onContinue: () -> Unit = {},
    val onLater: () -> Unit = {},
    val onOpen: (MakerSetting) -> Unit = {},
)

/** The step of [uiState] as design 6 draws it: where the member is, the explanation, and its buttons at the bottom. */
@Composable
internal fun LocationSetupContent(
    uiState: LocationSetupUiState,
    actions: LocationSetupActions,
    modifier: Modifier = Modifier,
) {
    val step = uiState.step ?: return
    val buttons = buttonsOf(step, uiState.childWithoutControl)
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .background(NhaTheme.colors.background)
                .safeDrawingPadding()
                .testTag("location-setup"),
    ) {
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            val number = uiState.number
            if (number == null) {
                StepProgress(label = stringResource(Res.string.location_phone_setup_optional), done = 0, count = 0)
            } else {
                StepProgress(
                    label = stringResource(Res.string.location_phone_setup_step_of, number, uiState.numberedCount),
                    done = number,
                    count = uiState.numberedCount,
                )
            }
            when (step) {
                SetupStep.Location -> LocationStep(uiState.childWithoutControl)
                SetupStep.Background -> BackgroundStep(uiState.backgroundOption)
                SetupStep.Battery -> BatteryStep(atStart = uiState.atStart, now = uiState.phone)
                SetupStep.Maker -> uiState.phone.maker?.let { MakerStep(it, actions.onOpen) }
                SetupStep.PhysicalActivity -> PhysicalActivityStep()
            }
        }
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            Button(
                text = stringResource(buttons.primary),
                onClick = actions.onContinue,
                loading = uiState.busy,
                modifier = Modifier.fillMaxWidth(),
            )
            buttons.secondary?.let { secondary ->
                Button(
                    text = stringResource(secondary),
                    onClick = actions.onLater,
                    variant = ButtonVariant.Ghost,
                    enabled = !uiState.busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** A step's buttons, as design 6 names them; a Child without control can't put location off. */
private class StepButtons(
    val primary: StringResource,
    val secondary: StringResource?,
)

private fun buttonsOf(
    step: SetupStep,
    childWithoutControl: Boolean,
): StepButtons =
    when (step) {
        SetupStep.Location -> {
            StepButtons(
                Res.string.location_phone_setup_continue,
                Res.string.location_phone_setup_not_now.takeUnless { childWithoutControl },
            )
        }

        SetupStep.Background -> {
            StepButtons(Res.string.location_phone_setup_continue, Res.string.location_phone_setup_no_thanks)
        }

        SetupStep.Battery -> {
            StepButtons(Res.string.location_phone_setup_continue, Res.string.location_phone_setup_not_now)
        }

        SetupStep.Maker -> {
            StepButtons(Res.string.location_phone_setup_done, Res.string.location_phone_setup_later)
        }

        SetupStep.PhysicalActivity -> {
            StepButtons(Res.string.location_phone_setup_continue, Res.string.location_phone_setup_skip)
        }
    }

/** A step's picture, title and lead, with [details] under them. */
@Composable
private fun StepIntro(
    icon: DrawableResource,
    title: String,
    lead: String,
    details: @Composable ColumnScope.() -> Unit = {},
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        StepArt(icon)
        Text(
            text = title,
            style = NhaTheme.typography.pageTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = lead, style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground)
        details()
    }
}

/** Design 6.1: why the app needs location; a Child without control is told their Parents see them. */
@Composable
private fun LocationStep(childWithoutControl: Boolean) {
    StepIntro(
        icon = Res.drawable.ic_map_pin,
        title = stringResource(Res.string.location_phone_setup_location_title),
        lead = stringResource(Res.string.location_phone_setup_location_lead),
    ) {
        if (childWithoutControl) {
            StepPoint(
                Res.drawable.ic_users,
                stringResource(Res.string.location_phone_setup_location_parents_title),
                stringResource(Res.string.location_phone_setup_location_parents_body),
            )
            StepPoint(
                Res.drawable.ic_lock,
                stringResource(Res.string.location_phone_setup_location_children_title),
                stringResource(Res.string.location_phone_setup_location_children_body),
            )
        } else {
            StepPoint(
                Res.drawable.ic_users,
                stringResource(Res.string.location_phone_setup_location_choose_title),
                stringResource(Res.string.location_phone_setup_location_choose_body),
            )
            StepPoint(
                Res.drawable.ic_pause,
                stringResource(Res.string.location_phone_setup_location_pause_title),
                stringResource(Res.string.location_phone_setup_location_pause_body),
            )
        }
        StepPoint(
            Res.drawable.ic_bell,
            stringResource(Res.string.location_phone_setup_location_in_sight_title),
            stringResource(Res.string.location_phone_setup_location_in_sight_body),
        )
    }
}

/**
 * Design 6.2: Google Play's prominent disclosure word for word, then the setting to choose as Android names it
 * ([option]), or as the app does where Android doesn't say.
 */
@Composable
private fun BackgroundStep(option: String?) {
    val label = option ?: stringResource(Res.string.location_phone_setup_background_allow_all_the_time)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        StepArt(Res.drawable.ic_radar)
        Text(
            text = stringResource(Res.string.location_phone_setup_background_title),
            style = NhaTheme.typography.pageTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        Alert(text = stringResource(Res.string.location_phone_setup_background_disclosure), variant = AlertVariant.Info)
        Text(
            text = stringResource(Res.string.location_phone_setup_background_choose, label),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.foreground,
        )
        StepPoint(
            Res.drawable.ic_info,
            stringResource(Res.string.location_phone_setup_background_without_title),
            stringResource(Res.string.location_phone_setup_background_without_body),
        )
    }
}

/**
 * Design 6.3: battery optimisation off, and "Pause app activity if unused" off on Android 12 and newer: each switch
 * that was on [atStart], ticked once it is off [now].
 */
@Composable
private fun BatteryStep(
    atStart: PhoneReadiness,
    now: PhoneReadiness,
) {
    val done = stringResource(Res.string.location_phone_setup_battery_done)
    val open = stringResource(Res.string.location_phone_setup_open)
    StepIntro(
        icon = Res.drawable.ic_battery_charging,
        title = stringResource(Res.string.location_phone_setup_battery_title),
        lead = stringResource(Res.string.location_phone_setup_battery_lead),
    ) {
        if (atStart.batteryOptimised) {
            ChecklistRow(
                title = stringResource(Res.string.location_phone_setup_battery_optimisation_title),
                hint = if (now.batteryOptimised) stringResource(Res.string.location_phone_setup_battery_optimisation_hint) else done,
                done = !now.batteryOptimised,
                openLabel = open,
            )
        }
        if (atStart.unusedAppRestrictions) {
            ChecklistRow(
                title = stringResource(Res.string.location_phone_setup_battery_unused_title),
                hint = if (now.unusedAppRestrictions) stringResource(Res.string.location_phone_setup_battery_unused_hint) else done,
                done = !now.unusedAppRestrictions,
                openLabel = open,
            )
        }
    }
}

/** Design 6.4: the [maker]'s checklist, each setting with Open where the app can link to its screen. */
@Composable
private fun MakerStep(
    maker: PhoneMaker,
    onOpen: (MakerSetting) -> Unit,
) {
    val settings = maker.checklist
    val open = stringResource(Res.string.location_phone_setup_open)
    StepIntro(
        icon = Res.drawable.ic_smartphone,
        title = pluralStringResource(Res.plurals.location_phone_setup_maker_title, settings.size, settings.size, maker.displayName),
        lead = stringResource(Res.string.location_phone_setup_maker_lead, maker.displayName),
    ) {
        settings.forEach { setting ->
            val texts = makerSettingTexts.getValue(setting)
            ChecklistRow(
                title = stringResource(texts.title),
                hint = stringResource(texts.hint),
                done = false,
                openLabel = open,
                onOpen = if (setting.opens) ({ onOpen(setting) }) else null,
            )
        }
    }
}

/** Design 6.4, in the `play` build only: "Physical activity", optional. */
@Composable
private fun PhysicalActivityStep() {
    StepIntro(
        icon = Res.drawable.ic_footprints,
        title = stringResource(Res.string.location_phone_setup_activity_title),
        lead = stringResource(Res.string.location_phone_setup_activity_lead),
    ) {
        StepPoint(
            Res.drawable.ic_circle_check,
            stringResource(Res.string.location_phone_setup_activity_not_needed_title),
            stringResource(Res.string.location_phone_setup_activity_not_needed_body),
        )
    }
}
