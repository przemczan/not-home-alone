package com.nothomealone.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.applock.LockAgain
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_open_settings
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_text_setting
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_title
import com.nothomealone.resources.mobile_app_lock_off
import com.nothomealone.resources.mobile_app_lock_setting_after_fifteen_minutes
import com.nothomealone.resources.mobile_app_lock_setting_after_five_minutes
import com.nothomealone.resources.mobile_app_lock_setting_after_one_minute
import com.nothomealone.resources.mobile_app_lock_setting_again
import com.nothomealone.resources.mobile_app_lock_setting_at_once
import com.nothomealone.resources.mobile_app_lock_setting_at_once_supporting
import com.nothomealone.resources.mobile_app_lock_setting_hint
import com.nothomealone.resources.mobile_app_lock_setting_screenshots_hint
import com.nothomealone.resources.mobile_app_lock_setting_switch
import com.nothomealone.resources.mobile_app_lock_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SettingSwitchRow
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What the app lock's row shows at its end: when it locks again, or that it is off. */
internal fun appLockValue(lockAgain: LockAgain?): StringResource =
    when (lockAgain) {
        null -> Res.string.mobile_app_lock_off
        LockAgain.AtOnce -> Res.string.mobile_app_lock_setting_at_once
        LockAgain.AfterOneMinute -> Res.string.mobile_app_lock_setting_after_one_minute
        LockAgain.AfterFiveMinutes -> Res.string.mobile_app_lock_setting_after_five_minutes
        LockAgain.AfterFifteenMinutes -> Res.string.mobile_app_lock_setting_after_fifteen_minutes
    }

/**
 * The switch, which moves once the member unlocked, and while it is on the four times, which save at once and leave the
 * panel open. With no screen lock on the phone it says so instead, with a button to the phone's settings where one may.
 */
@Composable
internal fun appLockPanel(
    setting: AppLockSetting,
    actions: SettingsActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.mobile_app_lock_title)
    val opensPhoneSettings = !setting.hasScreenLock && setting.opensPhoneSettings
    return DockPanel(
        key = SettingsPanel.AppLock,
        title = title,
        onClose = onClose,
        row = if (opensPhoneSettings) ({ OpenPhoneSettingsRow(actions.onOpenPhoneSettings) }) else null,
    ) {
        PanelTitle(title)
        SettingSwitchRow(
            text = stringResource(Res.string.mobile_app_lock_setting_switch),
            icon = Res.drawable.ic_lock,
            checked = setting.lockAgain != null,
            onCheckedChange = actions.onAppLockSwitched,
            enabled = setting.hasScreenLock,
        )
        if (setting.hasScreenLock) {
            setting.lockAgain?.let { LockAgainRows(it, actions.onLockAgainChosen) }
            PanelHint(appLockHint(setting.blocksScreenshots))
        } else {
            PanelText(stringResource(Res.string.mobile_app_lock_no_screen_lock_title), prominent = true)
            PanelHint(stringResource(Res.string.mobile_app_lock_no_screen_lock_text_setting))
        }
    }
}

@Composable
private fun OpenPhoneSettingsRow(onOpen: () -> Unit) =
    DockButtonRow(
        text = stringResource(Res.string.mobile_app_lock_no_screen_lock_open_settings),
        icon = Res.drawable.ic_external_link,
        onClick = onOpen,
    )

@Composable
private fun LockAgainRows(
    picked: LockAgain,
    onPick: (LockAgain) -> Unit,
) {
    PanelLabel(stringResource(Res.string.mobile_app_lock_setting_again))
    Column(modifier = Modifier.selectableGroup()) {
        LockAgain.entries.forEach { time ->
            PickRow(
                text = stringResource(appLockValue(time)),
                picked = time == picked,
                onPick = { onPick(time) },
                supporting =
                    stringResource(Res.string.mobile_app_lock_setting_at_once_supporting).takeIf { time == LockAgain.AtOnce },
            )
        }
    }
}

@Composable
private fun appLockHint(blocksScreenshots: Boolean): String {
    val hint = stringResource(Res.string.mobile_app_lock_setting_hint)
    return if (blocksScreenshots) "$hint ${stringResource(Res.string.mobile_app_lock_setting_screenshots_hint)}" else hint
}
