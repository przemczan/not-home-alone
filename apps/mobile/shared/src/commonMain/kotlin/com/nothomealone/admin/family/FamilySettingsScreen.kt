package com.nothomealone.admin.family

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.modules.moduleLabel
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.ProfileClock
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_saving
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_family_forbidden
import com.nothomealone.resources.common_settings_family_invalid
import com.nothomealone.resources.common_settings_family_mobile_getting
import com.nothomealone.resources.common_settings_family_mobile_name_saved
import com.nothomealone.resources.common_settings_family_mobile_status
import com.nothomealone.resources.common_settings_family_mobile_status_no_name
import com.nothomealone.resources.common_settings_family_mobile_time_zone_saved
import com.nothomealone.resources.common_settings_modules_forbidden
import com.nothomealone.resources.common_settings_modules_requires_off
import com.nothomealone.resources.common_settings_sections_family
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.text.ResourceText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Family, pushed from Settings and Members: [FamilySettingsContent] wired to [viewModel], its notices shown as
 * snackbars. It loads again each time it comes back to the front, as from a change made on the web. Whoever may not see
 * it is told so by the screen that opens it.
 */
@Composable
fun FamilySettingsScreen(
    navigator: ShellNavigator,
    viewModel: FamilySettingsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val environment = rememberResourceEnvironment()
    val open = rememberSaveable { mutableStateOf<FamilyPanel?>(null) }

    LaunchedEffect(viewModel, environment) {
        viewModel.notices.collect { notice ->
            if (notice == FamilyNotice.NameSaved && open.value == FamilyPanel.Name) open.value = null
            launch { snackbar.show(noticeText(notice).resolve(environment)) }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    FamilySettingsContent(
        uiState = uiState,
        snackbar = snackbar,
        open = open,
        actions =
            FamilySettingsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onSaveName = viewModel::onSaveName,
                onTimeZoneChosen = viewModel::onTimeZoneChosen,
                onSwitch = viewModel::onSwitch,
                onSwitchOffConfirmed = viewModel::onSwitchOffConfirmed,
                onSwitchOffDismissed = viewModel::onSwitchOffDismissed,
            ),
    )
}

private fun noticeText(notice: FamilyNotice): ResourceText =
    when (notice) {
        FamilyNotice.NameSaved -> {
            ResourceText.Single(Res.string.common_settings_family_mobile_name_saved)
        }

        FamilyNotice.TimeZoneSaved -> {
            ResourceText.Single(Res.string.common_settings_family_mobile_time_zone_saved)
        }

        is FamilyNotice.RequiresOff -> {
            val names = notice.moduleKeys.map { key -> moduleLabel(key).name?.let { ResourceText.Single(it) } ?: ResourceText.Plain(key) }
            ResourceText.Plural(
                Res.plurals.common_settings_modules_requires_off,
                names.size,
                listOf(ResourceText.Joined(names, MODULE_SEPARATOR)),
            )
        }

        FamilyNotice.SettingsForbidden -> {
            ResourceText.Single(Res.string.common_settings_family_forbidden)
        }

        FamilyNotice.ModulesForbidden -> {
            ResourceText.Single(Res.string.common_settings_modules_forbidden)
        }

        FamilyNotice.Invalid -> {
            ResourceText.Single(Res.string.common_settings_family_invalid)
        }

        is FamilyNotice.Failed -> {
            ResourceText.Single(
                if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable,
            )
        }
    }

/** What the screen's controls do: [FamilySettingsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class FamilySettingsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onSaveName: (String) -> Unit = {},
    val onTimeZoneChosen: (String) -> Unit = {},
    val onSwitch: (ModuleSwitch, Boolean) -> Unit = { _, _ -> },
    val onSwitchOffConfirmed: () -> Unit = {},
    val onSwitchOffDismissed: () -> Unit = {},
)

/**
 * Family as drawn from [uiState]: its name and time zone, each opening from the dock, and a switch for each module. The
 * dock finds one of them.
 */
@Composable
internal fun FamilySettingsContent(
    uiState: FamilySettingsUiState,
    actions: FamilySettingsActions,
    snackbar: SnackbarHostState,
    open: MutableState<FamilyPanel?> = rememberSaveable { mutableStateOf(null) },
    clock: ProfileClock = ProfileClock(),
) {
    val onOpen: (FamilyPanel) -> Unit = { open.value = it }
    ScreenLayout(
        title = stringResource(Res.string.common_settings_sections_family),
        status = familyStatus(uiState, clock),
        onBack = actions.onBack,
        dock = { dock ->
            SettingsDock(
                state = dock,
                snackbar = snackbar,
                settings = foundFamilySettings(uiState, onOpen, actions.onSwitch),
                panel = familyPanel(uiState, open.value, actions, clock, onClose = { open.value = null }),
                row = if (uiState.family is LoadState.Error) ({ TryAgainRow(actions.onRefresh) }) else null,
            )
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { FamilyList(uiState, padding, onOpen, actions.onSwitch) }
    }
}

@Composable
private fun familyStatus(
    uiState: FamilySettingsUiState,
    clock: ProfileClock,
): ScreenStatus =
    if (uiState.saving || uiState.pending != null) {
        ScreenStatus(stringResource(Res.string.accounts_member_mobile_saving))
    } else {
        loadedStatus(uiState.family, uiState.offline, clock.zone, Res.string.common_settings_family_mobile_getting) { family ->
            val name = family.settings.name
            ScreenStatus(
                if (name.isNullOrEmpty()) {
                    stringResource(Res.string.common_settings_family_mobile_status_no_name)
                } else {
                    stringResource(Res.string.common_settings_family_mobile_status, name)
                },
            )
        }
    }
