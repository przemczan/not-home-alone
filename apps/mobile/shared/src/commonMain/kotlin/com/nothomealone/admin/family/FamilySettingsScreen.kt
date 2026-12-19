package com.nothomealone.admin.family

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.admin.data.FAMILY_NAME_MAX_LENGTH
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.TimeZoneSheet
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_time_zone_use_device
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_family_forbidden
import com.nothomealone.resources.common_settings_family_group
import com.nothomealone.resources.common_settings_family_intro
import com.nothomealone.resources.common_settings_family_invalid
import com.nothomealone.resources.common_settings_family_load_failed
import com.nothomealone.resources.common_settings_family_name_hint
import com.nothomealone.resources.common_settings_family_name_label
import com.nothomealone.resources.common_settings_family_name_too_long
import com.nothomealone.resources.common_settings_family_saved
import com.nothomealone.resources.common_settings_family_time_zone_hint
import com.nothomealone.resources.common_settings_family_time_zone_label
import com.nothomealone.resources.common_settings_optional
import com.nothomealone.resources.common_settings_save
import com.nothomealone.resources.ic_globe
import com.nothomealone.settings.signinmethods.ui.rememberHeldTextFieldState
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Settings › Family (design 14.7), pushed from Settings › Name and time zone: [FamilySettingsContent] wired to
 * [viewModel], its notices shown as snackbars. Whoever may not see it gets 11.14 from the screen that pushes it.
 */
@Composable
fun FamilySettingsScreen(
    navigator: ShellNavigator,
    viewModel: FamilySettingsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice)) }
        }
    }

    FamilySettingsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            remember(viewModel, navigator) {
                FamilySettingsActions(
                    onBack = navigator::back,
                    onRetry = viewModel::refresh,
                    onNameChange = viewModel::onNameChange,
                    onTimeZoneChosen = viewModel::onTimeZoneChosen,
                    onSave = viewModel::onSave,
                )
            },
    )
}

private suspend fun noticeText(notice: FamilySettingsNotice): String =
    when (notice) {
        FamilySettingsNotice.Saved -> {
            getString(Res.string.common_settings_family_saved)
        }

        FamilySettingsNotice.Forbidden -> {
            getString(Res.string.common_settings_family_forbidden)
        }

        FamilySettingsNotice.Invalid -> {
            getString(Res.string.common_settings_family_invalid)
        }

        is FamilySettingsNotice.Failed -> {
            getString(if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable)
        }
    }

/** What the screen's controls do: [FamilySettingsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class FamilySettingsActions(
    val onBack: () -> Unit = {},
    /** "Try again". */
    val onRetry: suspend () -> Unit = {},
    val onNameChange: (String) -> Unit = {},
    val onTimeZoneChosen: (String) -> Unit = {},
    val onSave: () -> Unit = {},
)

/**
 * Settings › Family as drawn from [uiState]: the top bar with "Save changes", the intro, the family's name and
 * its time zone, which opens the time zones with [deviceTimeZone], the phone's own, first.
 */
@Composable
internal fun FamilySettingsContent(
    uiState: FamilySettingsUiState,
    actions: FamilySettingsActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    deviceTimeZone: String = TimeZone.currentSystemDefault().id,
) {
    val scope = rememberCoroutineScope()
    val timeZoneSheet = rememberBottomSheetState(fullHeight = true)
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_settings_family_group),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            actions = {
                if (uiState.settings is LoadState.Content) {
                    Button(
                        text = stringResource(Res.string.common_settings_save),
                        onClick = actions.onSave,
                        variant = ButtonVariant.Ghost,
                        enabled = uiState.canSave,
                        loading = uiState.saving,
                        modifier = Modifier.testTag("family-save"),
                    )
                }
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.settings,
                errorTitle = stringResource(Res.string.common_settings_family_load_failed),
                onRetry = actions.onRetry,
                skeleton = { FamilySkeleton() },
            ) {
                Column(
                    modifier =
                        Modifier
                            .fillMaxSize()
                            .imePadding()
                            .verticalScroll(rememberScrollState())
                            .windowInsetsPadding(WindowInsets.navigationBars)
                            .padding(NhaSpacing.space4)
                            .testTag("family-form"),
                    verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                ) {
                    Text(
                        text = stringResource(Res.string.common_settings_family_intro),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                    NameField(uiState = uiState, onNameChange = actions.onNameChange)
                    PickerField(
                        label = stringResource(Res.string.common_settings_family_time_zone_label),
                        value = uiState.timeZone,
                        icon = Res.drawable.ic_globe,
                        onClick = { scope.launch { timeZoneSheet.show() } },
                        hint = stringResource(Res.string.common_settings_family_time_zone_hint),
                        enabled = !uiState.saving,
                        modifier = Modifier.testTag("family-time-zone"),
                    )
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    TimeZoneSheet(
        state = timeZoneSheet,
        timeZone = uiState.timeZone.takeUnless { it == deviceTimeZone },
        familyTimeZone = deviceTimeZone,
        onTimeZoneChosen = { zone -> actions.onTimeZoneChosen(zone ?: deviceTimeZone) },
        firstRowTitle = stringResource(Res.string.accounts_profile_time_zone_use_device, deviceTimeZone),
    )
}

@Composable
private fun NameField(
    uiState: FamilySettingsUiState,
    onNameChange: (String) -> Unit,
) {
    val name = rememberHeldTextFieldState(uiState.name, onNameChange)
    Field(
        label =
            stringResource(Res.string.common_settings_family_name_label) + " " +
                stringResource(Res.string.common_settings_optional),
        hint = stringResource(Res.string.common_settings_family_name_hint, FAMILY_NAME_MAX_LENGTH),
        error =
            if (uiState.nameTooLong) {
                stringResource(Res.string.common_settings_family_name_too_long, FAMILY_NAME_MAX_LENGTH)
            } else {
                null
            },
    ) { control ->
        Input(
            state = name,
            field = control,
            enabled = !uiState.saving,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
            modifier = Modifier.testTag("family-name"),
        )
    }
}

/** Two fields' labels and boxes, while the settings first load (design 11.1). */
@Composable
private fun FamilySkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.common_settings_family_group)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space10))
            repeat(2) {
                Skeleton(modifier = Modifier.fillMaxWidth(LABEL_WIDTH).height(NhaSpacing.space4))
                Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space12))
            }
        }
    }
}

private const val LABEL_WIDTH = 0.4f
