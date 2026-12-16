package com.nothomealone.notifications.push

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_off
import com.nothomealone.resources.mobile_push_device_blocked_text
import com.nothomealone.resources.mobile_push_device_blocked_title
import com.nothomealone.resources.mobile_push_device_choose_distributor
import com.nothomealone.resources.mobile_push_device_distributor
import com.nothomealone.resources.mobile_push_device_embedded_distributor
import com.nothomealone.resources.mobile_push_device_no_distributor_text
import com.nothomealone.resources.mobile_push_device_no_distributor_title
import com.nothomealone.resources.mobile_push_device_off_text
import com.nothomealone.resources.mobile_push_device_off_title
import com.nothomealone.resources.mobile_push_device_on
import com.nothomealone.resources.mobile_push_device_on_text
import com.nothomealone.resources.mobile_push_device_open_android_settings
import com.nothomealone.resources.mobile_push_device_shared_device_text
import com.nothomealone.resources.mobile_push_device_shared_device_title
import com.nothomealone.resources.mobile_push_device_turn_on
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SettingsCard
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Settings › Notifications' section about this phone (design 5.2), as [registrar] says push stands here:
 * Settings draws it through [NotificationsDeviceSection] and knows nothing of push itself.
 */
class PushDeviceSection(
    private val registrar: PushRegistrar,
) : NotificationsDeviceSection {
    @Composable
    override fun Content() {
        val state by registrar.state.collectAsStateWithLifecycle()
        val scope = rememberCoroutineScope()
        PushDeviceContent(
            state = state,
            actions =
                PushDeviceActions(
                    onTurnOn = { scope.launch { registrar.requestPermission() } },
                    onOpenAndroidSettings = registrar::openAndroidSettings,
                    onChooseDistributor = { packageName -> scope.launch { registrar.chooseDistributor(packageName) } },
                ),
        )
    }
}

/** What the section's buttons do: [PushDeviceSection] wires them to the registrar; tests pass only those they follow. */
internal class PushDeviceActions(
    /** "Turn on notifications": Android's dialog (design 1.8). */
    val onTurnOn: () -> Unit = {},
    val onOpenAndroidSettings: () -> Unit = {},
    /** A distributor chosen in the picker, by its package name. */
    val onChooseDistributor: (String) -> Unit = {},
)

/**
 * The section as drawn from [state]: nothing while it is checked or push isn't available, the distributor
 * pushes come through when they reach the phone, else the alert saying why they don't and what turns them
 * on. Like [NotificationsDeviceSection.None]'s place, it is the width of the screen and pads itself 16 dp.
 */
@Composable
internal fun PushDeviceContent(
    state: PushState,
    actions: PushDeviceActions,
    distributorSheet: BottomSheetState = rememberBottomSheetState(),
) {
    when (state) {
        PushState.Checking, PushState.NotAvailable -> {
            // Nothing known yet, or nothing push can offer until the next start.
        }

        is PushState.Active -> {
            PushActive(state, actions, distributorSheet)
        }

        PushState.PermissionNeeded -> {
            DeviceAlert(
                title = stringResource(Res.string.mobile_push_device_off_title),
                text = stringResource(Res.string.mobile_push_device_off_text),
                buttonLabel = stringResource(Res.string.mobile_push_device_turn_on),
                onButtonClick = actions.onTurnOn,
            )
        }

        PushState.BlockedByAndroid -> {
            DeviceAlert(
                title = stringResource(Res.string.mobile_push_device_blocked_title),
                text = stringResource(Res.string.mobile_push_device_blocked_text),
                buttonLabel = stringResource(Res.string.mobile_push_device_open_android_settings),
                onButtonClick = actions.onOpenAndroidSettings,
            )
        }

        PushState.NoDistributor -> {
            DeviceAlert(
                title = stringResource(Res.string.mobile_push_device_no_distributor_title),
                text = stringResource(Res.string.mobile_push_device_no_distributor_text),
                variant = AlertVariant.Info,
            )
        }

        PushState.SharedDevice -> {
            DeviceAlert(
                title = stringResource(Res.string.mobile_push_device_shared_device_title),
                text = stringResource(Res.string.mobile_push_device_shared_device_text),
                variant = AlertVariant.Info,
            )
        }
    }
}

/**
 * Design 5.2's alert: the bell crossed out, what stops pushes on this phone and, when the member can do
 * something about it, the button labelled [buttonLabel]. Android's own state is a warning; what the
 * member can't change from here is information.
 */
@Composable
private fun DeviceAlert(
    title: String,
    text: String,
    variant: AlertVariant = AlertVariant.Warning,
    buttonLabel: String? = null,
    onButtonClick: () -> Unit = {},
) {
    Box(modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4)) {
        Alert(
            text = text,
            title = title,
            variant = variant,
            icon = Res.drawable.ic_bell_off,
            footer = buttonLabel?.let { label -> { Button(text = label, onClick = onButtonClick, variant = ButtonVariant.Secondary) } },
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/**
 * Pushes reach this phone: through which distributor, and with more than one installed, the row that
 * opens the picker to choose another.
 */
@Composable
private fun PushActive(
    state: PushState.Active,
    actions: PushDeviceActions,
    distributorSheet: BottomSheetState,
) {
    val scope = rememberCoroutineScope()
    val current = distributorLabel(state.distributors.firstOrNull { it.packageName == state.distributor }, state.distributor)
    val choosable = state.distributors.size > 1
    Box(modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4)) {
        SettingsCard {
            ListRow(
                title = stringResource(Res.string.mobile_push_device_on),
                supportingText = stringResource(Res.string.mobile_push_device_on_text, current),
                leading = { Icon(icon = Res.drawable.ic_bell, contentDescription = null) },
            )
            if (choosable) {
                RowDivider()
                ListRow(
                    title = stringResource(Res.string.mobile_push_device_distributor),
                    supportingText = current,
                    trailing = { ListRowChevron() },
                    onClick = { scope.launch { distributorSheet.show() } },
                )
            }
        }
    }
    if (choosable) {
        DistributorSheet(
            state = distributorSheet,
            distributors = state.distributors,
            current = state.distributor,
            onChoose = { packageName ->
                if (packageName != state.distributor) actions.onChooseDistributor(packageName)
                scope.launch { distributorSheet.hide() }
            },
        )
    }
}

/** "Choose a distributor": each one installed, the one in use chosen; choosing one closes the sheet. */
@Composable
private fun DistributorSheet(
    state: BottomSheetState,
    distributors: List<PushDistributor>,
    current: String,
    onChoose: (String) -> Unit,
) {
    val choices = distributors.map { Choice(value = it.packageName, title = distributorLabel(it, it.packageName)) }
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.mobile_push_device_choose_distributor)) {
        ChoiceList(choices = choices, selected = current, onChoose = onChoose)
    }
}

/** The name the member knows a distributor by: the Play build's embedded one is Google Play services. */
@Composable
private fun distributorLabel(
    distributor: PushDistributor?,
    packageName: String,
): String =
    when {
        distributor == null -> packageName
        distributor.embedded -> stringResource(Res.string.mobile_push_device_embedded_distributor)
        else -> distributor.label
    }
