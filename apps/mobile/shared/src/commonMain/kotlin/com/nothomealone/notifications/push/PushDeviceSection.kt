package com.nothomealone.notifications.push

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.NotificationSettingsPart
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_off
import com.nothomealone.resources.accounts_settings_mobile_on
import com.nothomealone.resources.accounts_settings_mobile_push_notifications
import com.nothomealone.resources.accounts_settings_mobile_this_device
import com.nothomealone.resources.ic_bell_off
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_radar
import com.nothomealone.resources.mobile_push_device_blocked_text
import com.nothomealone.resources.mobile_push_device_blocked_title
import com.nothomealone.resources.mobile_push_device_choose_distributor
import com.nothomealone.resources.mobile_push_device_distributor
import com.nothomealone.resources.mobile_push_device_embedded_distributor
import com.nothomealone.resources.mobile_push_device_no_distributor_text
import com.nothomealone.resources.mobile_push_device_no_distributor_title
import com.nothomealone.resources.mobile_push_device_not_on_ios_text
import com.nothomealone.resources.mobile_push_device_not_on_ios_title
import com.nothomealone.resources.mobile_push_device_off_text
import com.nothomealone.resources.mobile_push_device_off_title
import com.nothomealone.resources.mobile_push_device_on_supporting
import com.nothomealone.resources.mobile_push_device_shared_device_text
import com.nothomealone.resources.mobile_push_device_shared_device_title
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.settings.notifications.PhonePush
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingSwitchRow
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Settings › Notifications' section about this phone, as [registrar] says push stands here: Settings draws it through
 * [NotificationsDeviceSection] and knows nothing of push itself.
 */
class PushDeviceSection(
    private val registrar: PushRegistrar,
) : NotificationsDeviceSection {
    @Composable
    override fun phonePush(): PhonePush {
        val state by registrar.state.collectAsStateWithLifecycle()
        val scope = rememberCoroutineScope()
        return pushOnPhone(
            state = state,
            actions =
                PushDeviceActions(
                    onTurnOn = { scope.launch { registrar.turnOn() } },
                    onTurnOff = registrar::turnOff,
                    onOpenAndroidSettings = registrar::openAndroidSettings,
                    onChooseDistributor = { packageName -> scope.launch { registrar.chooseDistributor(packageName) } },
                ),
        )
    }
}

/** What the section does: [PushDeviceSection] wires it to the registrar; tests pass only what they follow. */
internal class PushDeviceActions(
    /** Turns push on here, after Android's dialog where it still asks. */
    val onTurnOn: () -> Unit = {},
    val onTurnOff: () -> Unit = {},
    val onOpenAndroidSettings: () -> Unit = {},
    /** A distributor chosen in the panel, by its package name. */
    val onChooseDistributor: (String) -> Unit = {},
)

/**
 * The section as drawn from [state]: nothing while push isn't available, its switch and the distributor pushes come
 * through while they reach the phone, else a box saying why they don't, which leads to what turns them on.
 */
@Composable
internal fun pushOnPhone(
    state: PushState,
    actions: PushDeviceActions,
): PhonePush =
    when (state) {
        PushState.NotAvailable -> {
            PhonePush(off = false, part = NotificationSettingsPart())
        }

        // The registration is on its way: the switch keeps its place and waits.
        PushState.Checking -> {
            PhonePush(off = false, part = checkingPart())
        }

        is PushState.Active -> {
            PhonePush(off = false, part = pushActive(state, actions))
        }

        PushState.PermissionNeeded, PushState.TurnedOff -> {
            pushOff(Res.string.mobile_push_device_off_title, Res.string.mobile_push_device_off_text, onFix = actions.onTurnOn)
        }

        PushState.BlockedByAndroid -> {
            pushOff(
                Res.string.mobile_push_device_blocked_title,
                Res.string.mobile_push_device_blocked_text,
                onFix = actions.onOpenAndroidSettings,
            )
        }

        PushState.NoDistributor -> {
            pushOff(Res.string.mobile_push_device_no_distributor_title, Res.string.mobile_push_device_no_distributor_text)
        }

        PushState.NotOnThisPlatform -> {
            pushOff(Res.string.mobile_push_device_not_on_ios_title, Res.string.mobile_push_device_not_on_ios_text)
        }

        PushState.SharedDevice -> {
            pushOff(Res.string.mobile_push_device_shared_device_title, Res.string.mobile_push_device_shared_device_text)
        }
    }

/** What stops pushes here. A tap goes to the fix with [onFix]; without one, the member can't change it from here. */
@Composable
private fun pushOff(
    title: StringResource,
    text: StringResource,
    onFix: (() -> Unit)? = null,
): PhonePush {
    val found =
        onFix?.let {
            FoundSetting(
                text = stringResource(Res.string.accounts_settings_mobile_push_notifications),
                icon = Res.drawable.ic_bell_ring,
                value = stringResource(Res.string.accounts_settings_mobile_off),
                onOpen = it,
            )
        }
    return PhonePush(
        off = true,
        part =
            NotificationSettingsPart(settings = listOfNotNull(found)) {
                if (onFix != null) {
                    WarningRow(stringResource(title), stringResource(text), Res.drawable.ic_bell_off, onClick = onFix)
                } else {
                    CalloutRow(stringResource(title), stringResource(text)) {
                        Icon(icon = Res.drawable.ic_bell_off, contentDescription = null, tint = NhaTheme.colors.foreground)
                    }
                }
            },
    )
}

/** What opens from the dock while push is on. */
private enum class PushPanel { Switch, Distributor }

/**
 * Push's switch, then the distributor, which can be changed with more than one installed. The switch found in the dock
 * opens there, so finding it turns nothing off.
 */
@Composable
private fun pushActive(
    state: PushState.Active,
    actions: PushDeviceActions,
): NotificationSettingsPart {
    var open by rememberSaveable { mutableStateOf<PushPanel?>(null) }
    val onClose = { open = null }
    val distributor =
        FoundSetting(
            text = stringResource(Res.string.mobile_push_device_distributor),
            icon = Res.drawable.ic_radar,
            value = distributorLabel(state.distributors.firstOrNull { it.packageName == state.distributor }, state.distributor),
            onOpen = { open = PushPanel.Distributor },
        )
    val push =
        FoundSetting(
            text = stringResource(Res.string.accounts_settings_mobile_push_notifications),
            icon = Res.drawable.ic_bell_ring,
            value = stringResource(Res.string.accounts_settings_mobile_on),
            onOpen = { open = PushPanel.Switch },
        )
    val choosable = state.distributors.size > 1
    return NotificationSettingsPart(
        settings = listOfNotNull(push, distributor.takeIf { choosable }),
        panel =
            when (open) {
                null -> null
                PushPanel.Switch -> switchPanel(actions.onTurnOff, onClose)
                PushPanel.Distributor -> if (choosable) distributorPanel(state, actions.onChooseDistributor, onClose) else null
            },
    ) {
        SectionTitle(stringResource(Res.string.accounts_settings_mobile_this_device))
        PushSwitch(checked = true, onCheckedChange = { actions.onTurnOff() })
        SettingRow(
            text = distributor.text,
            icon = distributor.icon,
            supporting = distributor.value,
            onClick = distributor.onOpen.takeIf { choosable },
        )
    }
}

private fun checkingPart() =
    NotificationSettingsPart {
        SectionTitle(stringResource(Res.string.accounts_settings_mobile_this_device))
        PushSwitch(checked = true, enabled = false, onCheckedChange = {})
    }

@Composable
private fun switchPanel(
    onTurnOff: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_settings_mobile_this_device)
    return DockPanel(key = PushPanel.Switch, title = title, onClose = onClose) {
        PanelTitle(title)
        PushSwitch(checked = true, onCheckedChange = {
            onClose()
            onTurnOff()
        })
    }
}

@Composable
private fun PushSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    enabled: Boolean = true,
) {
    SettingSwitchRow(
        text = stringResource(Res.string.accounts_settings_mobile_push_notifications),
        icon = Res.drawable.ic_bell_ring,
        checked = checked,
        onCheckedChange = onCheckedChange,
        supporting = stringResource(Res.string.mobile_push_device_on_supporting),
        enabled = enabled,
    )
}

/** "Choose a distributor": each one installed, the one in use picked; a pick applies at once and closes the panel. */
@Composable
private fun distributorPanel(
    state: PushState.Active,
    onChoose: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.mobile_push_device_choose_distributor)
    return DockPanel(key = "push-distributor", title = title, onClose = onClose) {
        PanelTitle(title)
        state.distributors.forEach { distributor ->
            PickRow(
                text = distributorLabel(distributor, distributor.packageName),
                picked = distributor.packageName == state.distributor,
                onPick = {
                    if (distributor.packageName != state.distributor) onChoose(distributor.packageName)
                    onClose()
                },
            )
        }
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
