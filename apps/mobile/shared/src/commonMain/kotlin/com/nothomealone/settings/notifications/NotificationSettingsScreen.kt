package com.nothomealone.settings.notifications

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.NotificationSettingsPart
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_everywhere
import com.nothomealone.resources.accounts_settings_mobile_getting_notifications
import com.nothomealone.resources.accounts_settings_mobile_no_push_from_to
import com.nothomealone.resources.accounts_settings_mobile_off
import com.nothomealone.resources.accounts_settings_mobile_push_off
import com.nothomealone.resources.accounts_settings_mobile_quiet_hours_save_failed
import com.nothomealone.resources.accounts_settings_mobile_type_email_unavailable
import com.nothomealone.resources.accounts_settings_mobile_type_save_failed
import com.nothomealone.resources.calendar_reminders_screen_load_failed
import com.nothomealone.resources.common_account_menu_notifications
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.notifications_settings_quiet_hours_saved
import com.nothomealone.resources.notifications_settings_quiet_hours_title
import com.nothomealone.resources.notifications_settings_types_empty
import com.nothomealone.shell.AccountScreens
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Notifications, pushed from Settings: [NotificationSettingsContent] wired to [viewModel], its notices shown as
 * snackbars, and the quiet hours panel closed once they are saved. [openQuietHours] or a type's [openType] is open from
 * the start. The settings load again each time the member comes back to them, such as from the browser after confirming their email.
 */
@Composable
internal fun NotificationSettingsScreen(
    navigator: ShellNavigator,
    openQuietHours: Boolean = false,
    openType: String? = null,
    viewModel: NotificationSettingsViewModel = koinViewModel(),
    accountScreens: AccountScreens = koinInject(),
    enabledModules: EnabledModules = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val enabled by enabledModules.entries.collectAsStateWithLifecycle(enabledModules.currentEntries)
    val snackbar = rememberSnackbarHostState()
    val quietHoursOpen = rememberSaveable { mutableStateOf(openQuietHours) }
    val typeOpen = rememberSaveable { mutableStateOf(openType) }
    val profileRoute = accountScreens.profile?.route

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            if (notice == NotificationSettingsNotice.QuietHoursSaved) quietHoursOpen.value = false
            launch { snackbar.show(getString(noticeText(notice))) }
        }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }

    NotificationSettingsContent(
        uiState = uiState,
        snackbar = snackbar,
        quietHoursOpen = quietHoursOpen,
        typeOpen = typeOpen,
        moduleSections = moduleSectionsOf(enabled),
        actions =
            NotificationSettingsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onInAppChange = viewModel::onInAppChange,
                onPushChange = viewModel::onPushChange,
                onEmailChange = viewModel::onEmailChange,
                onOpenProfile = profileRoute?.let { route -> { navigator.push(route) } },
                onSaveQuietHours = viewModel::onSaveQuietHours,
                onQuietHoursChanged = viewModel::onQuietHoursChanged,
            ),
    )
}

/** The enabled modules' own sections, by module key. */
private fun moduleSectionsOf(enabled: List<ModuleEntry>): Map<String, NotificationSettingsSection> =
    enabled.mapNotNull { entry -> entry.notificationSettings?.let { entry.key to it } }.toMap()

private fun noticeText(notice: NotificationSettingsNotice) =
    when (notice) {
        NotificationSettingsNotice.TypeSaveFailed -> Res.string.accounts_settings_mobile_type_save_failed
        NotificationSettingsNotice.TypeEmailUnavailable -> Res.string.accounts_settings_mobile_type_email_unavailable
        NotificationSettingsNotice.QuietHoursSaved -> Res.string.notifications_settings_quiet_hours_saved
        NotificationSettingsNotice.QuietHoursSaveFailed -> Res.string.accounts_settings_mobile_quiet_hours_save_failed
    }

/** What the screen's controls do: [NotificationSettingsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class NotificationSettingsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onInAppChange: (NotificationTypeSetting, Boolean) -> Unit = { _, _ -> },
    val onPushChange: (NotificationTypeSetting, Boolean) -> Unit = { _, _ -> },
    val onEmailChange: (NotificationTypeSetting, Boolean) -> Unit = { _, _ -> },
    /** "Go to your profile", to confirm an email address; null hides it. */
    val onOpenProfile: (() -> Unit)? = {},
    val onSaveQuietHours: (QuietHours) -> Unit = {},
    val onQuietHoursChanged: () -> Unit = {},
)

/** A module's types, or the admins', under their [title], after the module's own [part]. */
private class TypeSection(
    val title: String,
    val types: List<NamedType>,
    val part: NotificationSettingsPart?,
)

/**
 * The notification settings as drawn from [uiState]: push on this phone (the bound [deviceSection]), quiet hours, then
 * each type by module, the admins' last, with where it reaches the member; its switches open from the dock and work
 * whatever Android allows this phone, as they are the member's on every device. A module's own section in
 * [moduleSections], by its key, comes first in its group.
 */
@Composable
internal fun NotificationSettingsContent(
    uiState: NotificationSettingsUiState,
    actions: NotificationSettingsActions,
    snackbar: SnackbarHostState,
    quietHoursOpen: MutableState<Boolean> = rememberSaveable { mutableStateOf(false) },
    /** The type whose switches are open, as the server names it. */
    typeOpen: MutableState<String?> = rememberSaveable { mutableStateOf(null) },
    deviceSection: NotificationsDeviceSection = koinInject(),
    moduleSections: Map<String, NotificationSettingsSection> = emptyMap(),
) {
    var openType by typeOpen
    val loaded = (uiState.settings as? LoadState.Content)?.data
    val push = deviceSection.phonePush()
    val sections = loaded?.let { typeSections(it, moduleSections, snackbar) }.orEmpty()
    val onOpenQuietHours = { quietHoursOpen.value = true }
    val onOpenType = { type: NamedType -> openType = type.type.type }
    ScreenLayout(
        title = stringResource(Res.string.common_account_menu_notifications),
        status =
            loadedStatus(
                uiState.settings,
                uiState.offline,
                TimeZone.currentSystemDefault(),
                Res.string.accounts_settings_mobile_getting_notifications,
            ) { settings ->
                ScreenStatus(
                    if (push.off) stringResource(Res.string.accounts_settings_mobile_push_off) else quietHoursText(settings.quietHours),
                )
            },
        onBack = actions.onBack,
        dock = { dock ->
            SettingsDock(
                state = dock,
                snackbar = snackbar,
                settings = if (loaded == null) emptyList() else foundSettings(push.part, sections, onOpenQuietHours, onOpenType),
                panel =
                    screenPanel {
                        if (loaded == null) {
                            null
                        } else {
                            ownPanel(uiState, loaded, actions, quietHoursOpen, sections, openType, onCloseType = { openType = null })
                                ?: push.part.panel
                                ?: sections.firstNotNullOfOrNull { it.part?.panel }
                        }
                    },
                row = if (uiState.settings is LoadState.Error) ({ TryAgainRow(actions.onRefresh) }) else null,
            )
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val settings = uiState.settings) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_bell,
                        title = stringResource(Res.string.calendar_reminders_screen_load_failed),
                        text = stringResource(loadErrorReason(settings.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                        push.part.content()
                        QuietHoursRow(settings.data.quietHours, onOpenQuietHours)
                        val emailAvailable = settings.data.emailAvailability == EmailAvailability.Available
                        sections.forEach { TypeSectionRows(it, emailAvailable, onOpenType) }
                        if (sections.isEmpty()) ScreenHint(stringResource(Res.string.notifications_settings_types_empty))
                    }
                }
            }
        }
    }
}

@Composable
private fun typeSections(
    settings: NotificationSettings,
    moduleSections: Map<String, NotificationSettingsSection>,
    snackbar: SnackbarHostState,
): List<TypeSection> =
    groupNotificationTypes(settings.types).map { group ->
        key(group.moduleKey) {
            TypeSection(
                title = group.title(),
                types = group.types.map { namedType(it) },
                part = moduleSections[group.moduleKey]?.part(snackbar),
            )
        }
    }

/** The quiet hours or the type's switches, whichever is open. */
@Composable
private fun ownPanel(
    uiState: NotificationSettingsUiState,
    settings: NotificationSettings,
    actions: NotificationSettingsActions,
    quietHoursOpen: MutableState<Boolean>,
    sections: List<TypeSection>,
    openType: String?,
    onCloseType: () -> Unit,
): DockPanel? {
    if (quietHoursOpen.value) {
        return quietHoursPanel(
            saved = settings.quietHours,
            timeZone = settings.timeZone,
            saving = uiState.savingQuietHours,
            sameTimes = uiState.quietHoursSameTimes,
            onSave = actions.onSaveQuietHours,
            onChanged = actions.onQuietHoursChanged,
            onClose = {
                quietHoursOpen.value = false
                actions.onQuietHoursChanged()
            },
        )
    }
    val type = sections.flatMap { it.types }.firstOrNull { it.type.type == openType } ?: return null
    return notificationTypePanel(type, settings.emailAvailability, actions, onClose = onCloseType)
}

@Composable
private fun foundSettings(
    push: NotificationSettingsPart,
    sections: List<TypeSection>,
    onOpenQuietHours: () -> Unit,
    onOpenType: (NamedType) -> Unit,
): List<FoundSetting> {
    val quietHours =
        FoundSetting(
            text = stringResource(Res.string.notifications_settings_quiet_hours_title),
            icon = Res.drawable.ic_moon,
            onOpen = onOpenQuietHours,
        )
    val ofModules =
        sections.flatMap { section ->
            section.part?.settings.orEmpty() +
                section.types.map { FoundSetting(it.name, it.icon, where = section.title, onOpen = { onOpenType(it) }) }
        }
    return push.settings + quietHours + ofModules
}

@Composable
private fun QuietHoursRow(
    quietHours: QuietHours,
    onOpen: () -> Unit,
) {
    SectionTitle(stringResource(Res.string.accounts_settings_mobile_everywhere))
    SettingRow(
        text = stringResource(Res.string.notifications_settings_quiet_hours_title),
        icon = Res.drawable.ic_moon,
        supporting =
            if (quietHours.enabled) {
                stringResource(Res.string.accounts_settings_mobile_no_push_from_to, clockText(quietHours.from), clockText(quietHours.to))
            } else {
                stringResource(Res.string.accounts_settings_mobile_off)
            },
        onClick = onOpen,
    )
}

@Composable
private fun TypeSectionRows(
    section: TypeSection,
    emailAvailable: Boolean,
    onOpenType: (NamedType) -> Unit,
) {
    SectionTitle(section.title)
    section.part?.content?.invoke()
    section.types.forEach { named ->
        SettingRow(
            text = named.name,
            icon = named.icon,
            supporting = reachesText(named.type, emailAvailable),
            onClick = { onOpenType(named) },
        )
    }
}
