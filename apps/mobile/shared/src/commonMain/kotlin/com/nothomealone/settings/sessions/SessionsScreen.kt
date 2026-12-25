package com.nothomealone.settings.sessions

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sessions_shared_device
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_action
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_body
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_confirm
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_title
import com.nothomealone.resources.accounts_sessions_signed_in
import com.nothomealone.resources.accounts_sessions_signed_out
import com.nothomealone.resources.accounts_sessions_this_device
import com.nothomealone.resources.accounts_settings_mobile_all_signed_out
import com.nothomealone.resources.accounts_settings_mobile_device_address
import com.nothomealone.resources.accounts_settings_mobile_device_signed_in
import com.nothomealone.resources.accounts_settings_mobile_devices
import com.nothomealone.resources.accounts_settings_mobile_devices_not_loaded
import com.nothomealone.resources.accounts_settings_mobile_find_device
import com.nothomealone.resources.accounts_settings_mobile_getting_devices
import com.nothomealone.resources.accounts_settings_mobile_no_device_matches
import com.nothomealone.resources.accounts_settings_mobile_other_devices
import com.nothomealone.resources.accounts_settings_mobile_sign_device_out
import com.nothomealone.resources.accounts_settings_mobile_signed_in_devices
import com.nothomealone.resources.accounts_settings_mobile_signing_out_everywhere
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayText
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.signout.signOutPanel
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.ResourceText
import com.nothomealone.text.isFoundBy
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.SECTION_ROWS_SHOWN
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.foundPanel
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Signed-in devices, pushed from Settings: [SessionsContent] wired to [viewModel], its notices shown as snackbars. */
@Composable
internal fun SessionsScreen(
    navigator: ShellNavigator,
    viewModel: SessionsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val environment = rememberResourceEnvironment()

    LaunchedEffect(viewModel, environment) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice).resolve(environment)) }
        }
    }

    SessionsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            SessionsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onEndSession = viewModel::onEndSession,
                onSignOut = viewModel::onSignOut,
                onConfirmSignOut = viewModel::onConfirmSignOut,
                onCancelSignOut = viewModel::onCancelSignOut,
                onEndAllSessions = viewModel::onEndAllSessions,
                onEndAllConfirmed = viewModel::onEndAllConfirmed,
                onEndAllDismissed = viewModel::onEndAllDismissed,
            ),
    )
}

private fun noticeText(notice: SessionsNotice): ResourceText =
    when (notice) {
        is SessionsNotice.Ended -> {
            ResourceText.Single(Res.string.accounts_sessions_signed_out, listOf(deviceName(notice.session)))
        }

        is SessionsNotice.EndFailed -> {
            val refused = notice.cause is ApiProblemException
            ResourceText.Single(if (refused) Res.string.common_errors_generic else Res.string.common_server_unreachable)
        }
    }

/** What the screen's controls do: [SessionsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class SessionsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onEndSession: (OwnSession) -> Unit = {},
    /** This phone's row: asks first. */
    val onSignOut: () -> Unit = {},
    val onConfirmSignOut: () -> Unit = {},
    val onCancelSignOut: () -> Unit = {},
    val onEndAllSessions: () -> Unit = {},
    val onEndAllConfirmed: () -> Unit = {},
    val onEndAllDismissed: () -> Unit = {},
)

/** What the screen itself has open; the questions are the ViewModel's. */
private sealed interface OpenedDevices {
    data object Options : OpenedDevices

    data class Device(
        val session: OwnSession,
    ) : OpenedDevices
}

/**
 * The devices as drawn from [uiState]: this phone, then the others by last use, each opening from the dock, which finds
 * one by name. [clock] says when each was used.
 */
@Composable
internal fun SessionsContent(
    uiState: SessionsUiState,
    actions: SessionsActions,
    snackbar: SnackbarHostState,
    clock: PhoneClock = PhoneClock(),
) {
    var opened by remember { mutableStateOf<OpenedDevices?>(null) }
    val find = rememberFindText()
    val sessions = (uiState.sessions as? LoadState.Content)?.data.orEmpty()
    val onOpen = { session: OwnSession -> if (session.current) actions.onSignOut() else opened = OpenedDevices.Device(session) }
    ScreenLayout(
        title = stringResource(Res.string.accounts_settings_mobile_signed_in_devices),
        status = sessionsStatus(uiState, clock),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                panel =
                    screenPanel {
                        questionOf(uiState, sessions.size, actions)
                            ?: openedPanel(opened, actions, clock, onClose = { opened = null })
                            ?: if (find.open && sessions.isNotEmpty()) foundDevicesPanel(find, sessions, clock, onOpen) else null
                    },
            ) {
                if (uiState.sessions is LoadState.Error) {
                    TryAgainRow(actions.onRefresh)
                } else {
                    DockFieldRow(
                        state = find.input,
                        onFocus = find::reopen,
                        placeholder = stringResource(Res.string.accounts_settings_mobile_find_device),
                        onOptions = { opened = OpenedDevices.Options },
                    )
                }
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (uiState.sessions) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_smartphone,
                        title = stringResource(Res.string.accounts_settings_mobile_devices_not_loaded),
                        text = stringResource(loadErrorReason(uiState.sessions.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    SectionedList(sections = deviceSections(sessions), keyOf = OwnSession::id, padding = padding) { session ->
                        DeviceRow(session, clock, onClick = { onOpen(session) })
                    }
                }
            }
        }
    }
}

@Composable
private fun sessionsStatus(
    uiState: SessionsUiState,
    clock: PhoneClock,
): ScreenStatus =
    if (uiState.endingAll) {
        ScreenStatus(stringResource(Res.string.accounts_settings_mobile_signing_out_everywhere))
    } else {
        loadedStatus(uiState.sessions, uiState.offline, clock.zone, Res.string.accounts_settings_mobile_getting_devices) { sessions ->
            ScreenStatus(pluralStringResource(Res.plurals.accounts_settings_mobile_devices, sessions.size, sessions.size))
        }
    }

@Composable
private fun deviceSections(sessions: List<OwnSession>): List<RowsSection<OwnSession>> {
    val (own, others) = sessions.partition { it.current }
    return listOf(
        RowsSection(key = "this-device", title = stringResource(Res.string.accounts_sessions_this_device), rows = own),
        RowsSection(
            key = "other-devices",
            title = stringResource(Res.string.accounts_settings_mobile_other_devices),
            rows = others,
            // A few are counted at a glance.
            count = others.size.takeIf { it > SECTION_ROWS_SHOWN },
        ),
    )
}

/** This phone says when it signed in, the others when they were last used. */
@Composable
private fun DeviceRow(
    session: OwnSession,
    clock: PhoneClock,
    onClick: () -> Unit,
) = SettingRow(
    text = deviceName(session).resolve(),
    icon = deviceIcon(session),
    supporting =
        if (session.current) {
            signedInText(session, clock)
        } else {
            deviceUsedText(session, clock)
        },
    onClick = onClick,
)

@Composable
private fun signedInText(
    session: OwnSession,
    clock: PhoneClock,
): String {
    val signedIn = stringResource(Res.string.accounts_sessions_signed_in, dayText(session.signedInAt, clock))
    return if (session.sharedDevice) "${stringResource(Res.string.accounts_sessions_shared_device)} · $signedIn" else signedIn
}

/** Signing out, here or everywhere, asks first. */
@Composable
private fun questionOf(
    uiState: SessionsUiState,
    devices: Int,
    actions: SessionsActions,
): DockPanel? {
    uiState.signOut?.let { return signOutPanel(it, onConfirm = actions.onConfirmSignOut, onCancel = actions.onCancelSignOut) }
    // Once confirmed, the status line says it goes on.
    if (!uiState.confirmingEndAll) return null
    return questionPanel(
        key = "sign-out-everywhere",
        title = stringResource(Res.string.accounts_sessions_sign_out_everywhere_title),
        text =
            if (devices > 0) {
                pluralStringResource(Res.plurals.accounts_settings_mobile_all_signed_out, devices, devices)
            } else {
                stringResource(Res.string.accounts_sessions_sign_out_everywhere_body)
            },
        act = stringResource(Res.string.accounts_sessions_sign_out_everywhere_confirm),
        onAct = actions.onEndAllConfirmed,
        onClose = actions.onEndAllDismissed,
    )
}

@Composable
private fun openedPanel(
    opened: OpenedDevices?,
    actions: SessionsActions,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel? =
    when (opened) {
        null -> null
        OpenedDevices.Options -> optionsPanel(actions, onClose)
        is OpenedDevices.Device -> devicePanel(opened.session, actions, clock, onClose)
    }

@Composable
private fun optionsPanel(
    actions: SessionsActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_settings_mobile_signed_in_devices)
    return DockPanel(key = OpenedDevices.Options, title = title, onClose = onClose) {
        PanelTitle(title)
        OptionRow(
            text = stringResource(Res.string.accounts_sessions_sign_out_everywhere_action),
            icon = Res.drawable.ic_log_out,
            destructive = true,
            onClick = closeThen(actions.onEndAllSessions),
        )
    }
}

/** Another device: when it was used, what it runs and where it signed in from, and signing it out at once. */
@Composable
private fun devicePanel(
    session: OwnSession,
    actions: SessionsActions,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel {
    val title = deviceName(session).resolve()
    val system = describeAppDevice(session.userAgent).system.takeIf { session.app }
    val address = session.ip?.let { stringResource(Res.string.accounts_settings_mobile_device_address, it) }
    return DockPanel(
        key = session.id,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_settings_mobile_sign_device_out),
                onClick = {
                    onClose()
                    actions.onEndSession(session)
                },
                icon = Res.drawable.ic_log_out,
                destructive = true,
            )
        },
    ) {
        PanelTitle(title, supporting = deviceUsedText(session, clock, exact = true))
        PanelText(
            stringResource(
                Res.string.accounts_settings_mobile_device_signed_in,
                dayText(session.signedInAt, clock),
                dayText(session.endsAt, clock),
            ),
        )
        listOfNotNull(system, address).takeIf { it.isNotEmpty() }?.let { PanelHint(it.joinToString(" · ")) }
    }
}

@Composable
private fun foundDevicesPanel(
    find: FindText,
    sessions: List<OwnSession>,
    clock: PhoneClock,
    onPick: (OwnSession) -> Unit,
): DockPanel =
    foundPanel(
        key = "devices-found",
        title = stringResource(Res.string.accounts_settings_mobile_find_device),
        find = find,
        found = sessions.filter { deviceName(it).resolve().isFoundBy(find.text) },
        noMatch = stringResource(Res.string.accounts_settings_mobile_no_device_matches),
        onPick = onPick,
    ) { session, onClick -> DeviceRow(session, clock, onClick = onClick) }
