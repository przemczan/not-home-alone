package com.nothomealone.location.setup

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_may_stop_body
import com.nothomealone.resources.location_phone_may_stop_every_use_body
import com.nothomealone.resources.location_phone_may_stop_every_use_title
import com.nothomealone.resources.location_phone_may_stop_fix
import com.nothomealone.resources.location_phone_may_stop_title
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * "Sharing may stop": each thing the phone lacks for sharing in the background, the worst first, with Fix ([onFix]). The
 * background row names the option to choose as the platform does ([backgroundOption]), or as the app does where it
 * doesn't say. With [everyUse], from the one location switch, it doesn't claim that someone sees the member, as reminders
 * and integrations need the phone just as much.
 */
@Composable
internal fun mayStopPanel(
    missing: List<MissingSetting>,
    backgroundOption: String?,
    words: SetupWords,
    everyUse: Boolean,
    onFix: (MissingSetting) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(mayStopTitle(everyUse))
    val body = if (everyUse) Res.string.location_phone_may_stop_every_use_body else Res.string.location_phone_may_stop_body
    return DockPanel(key = "sharing-may-stop", title = title, onClose = onClose) {
        PanelTitle(title, supporting = stringResource(body))
        val option = backgroundOption ?: stringResource(words.backgroundOption)
        missing.forEach { setting ->
            val texts = missingSettingTexts(words).getValue(setting)
            OptionRow(
                text = stringResource(texts.title),
                icon = texts.icon,
                supporting = stringResource(texts.hint, option),
                value = stringResource(Res.string.location_phone_may_stop_fix),
                onClick = closeThen { onFix(setting) },
                modifier = Modifier.testTag("location-may-stop-${setting.name}"),
            )
        }
    }
}

/** The panel's title, which the map's header says too. */
internal fun mayStopTitle(everyUse: Boolean): StringResource =
    if (everyUse) Res.string.location_phone_may_stop_every_use_title else Res.string.location_phone_may_stop_title
