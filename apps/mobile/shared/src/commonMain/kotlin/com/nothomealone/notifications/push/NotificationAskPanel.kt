package com.nothomealone.notifications.push

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.applock.coveredByAppLock
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_at_sign
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.mobile_push_ask_event_soon
import com.nothomealone.resources.mobile_push_ask_mention
import com.nothomealone.resources.mobile_push_ask_not_now
import com.nothomealone.resources.mobile_push_ask_settings_hint
import com.nothomealone.resources.mobile_push_ask_task_due
import com.nothomealone.resources.mobile_push_ask_title
import com.nothomealone.resources.mobile_push_ask_turn_on
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SettingRow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Opens the notification ask over Today when [ask] says to, while [onToday]: the shell draws it, so Today itself knows
 * nothing of push. "Not now", a swipe down, a tap outside and Back all answer [NotificationAsk.notNow]; the ask doesn't
 * come back.
 */
@Composable
fun NotificationAskSlot(
    onToday: Boolean,
    ask: NotificationAsk,
) {
    val shouldAsk by ask.shouldAsk.collectAsStateWithLifecycle(false)
    val scope = rememberCoroutineScope()
    var shown by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf(false) }
    val due = shouldAsk && onToday && !coveredByAppLock()
    LaunchedEffect(due) {
        if (due) {
            shown = true
            open = true
        }
    }
    if (!shown) return
    PanelOverScreen(
        panel =
            notificationAskPanel(
                onTurnOn = {
                    open = false
                    scope.launch { ask.turnOn() }
                },
                onNotNow = {
                    open = false
                    scope.launch { ask.notNow() }
                },
            ),
        open = open,
        onGone = { shown = false },
    )
}

/** The ask as drawn: three of the notifications the member can get, where to choose them later, then its two answers. */
@Composable
internal fun notificationAskPanel(
    onTurnOn: () -> Unit,
    onNotNow: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.mobile_push_ask_title)
    return DockPanel(
        key = "notification-ask",
        title = title,
        onClose = onNotNow,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.mobile_push_ask_turn_on),
                onClick = onTurnOn,
                icon = Res.drawable.ic_bell_ring,
                choices = listOf(DockChoice(stringResource(Res.string.mobile_push_ask_not_now), onNotNow)),
                hasCross = false,
            )
        },
    ) {
        PanelTitle(title)
        SettingRow(text = stringResource(Res.string.mobile_push_ask_mention), icon = Res.drawable.ic_at_sign)
        SettingRow(text = stringResource(Res.string.mobile_push_ask_task_due), icon = Res.drawable.ic_square_check)
        SettingRow(text = stringResource(Res.string.mobile_push_ask_event_soon), icon = Res.drawable.ic_calendar)
        PanelHint(stringResource(Res.string.mobile_push_ask_settings_hint))
    }
}
