package com.nothomealone.notifications.push

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_at_sign
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.mobile_push_ask_event_soon
import com.nothomealone.resources.mobile_push_ask_mention
import com.nothomealone.resources.mobile_push_ask_not_now
import com.nothomealone.resources.mobile_push_ask_settings_hint
import com.nothomealone.resources.mobile_push_ask_task_due
import com.nothomealone.resources.mobile_push_ask_title
import com.nothomealone.resources.mobile_push_ask_turn_on
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Opens the notification ask (design 1.7) over Today when [ask] says to, while [onToday]: the shell draws
 * it, so Today itself knows nothing of push. It opens expanded, as its buttons are what it is for. "Not now",
 * a swipe down, a tap on the scrim and Back all answer [NotificationAsk.notNow]; the ask doesn't come back.
 */
@Composable
fun NotificationAskSlot(
    onToday: Boolean,
    ask: NotificationAsk,
    sheet: BottomSheetState = rememberBottomSheetState(),
) {
    val shouldAsk by ask.shouldAsk.collectAsStateWithLifecycle(false)
    val scope = rememberCoroutineScope()
    var turnedOn by remember { mutableStateOf(false) }
    LaunchedEffect(shouldAsk && onToday) {
        if (shouldAsk && onToday) sheet.expand()
    }
    NotificationAskSheet(
        state = sheet,
        onTurnOn = {
            turnedOn = true
            scope.launch { sheet.hide() }
            scope.launch { ask.turnOn() }
        },
        onNotNow = { scope.launch { sheet.hide() } },
        onDismiss = {
            // However it closed, unless "Turn on notifications" answered already.
            if (!turnedOn) scope.launch { ask.notNow() }
        },
    )
}

/**
 * The ask as drawn: the bell, "Get notified when…" with three of the notification types the member can
 * get, where to choose them later, then "Turn on notifications" over "Not now". [onDismiss] follows any
 * close, the buttons' own included, once the sheet is off screen.
 */
@Composable
internal fun NotificationAskSheet(
    state: BottomSheetState,
    onTurnOn: () -> Unit,
    onNotNow: () -> Unit,
    onDismiss: () -> Unit,
) {
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        footer = {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Button(text = stringResource(Res.string.mobile_push_ask_turn_on), onClick = onTurnOn, modifier = Modifier.fillMaxWidth())
                Button(
                    text = stringResource(Res.string.mobile_push_ask_not_now),
                    onClick = onNotNow,
                    variant = ButtonVariant.Ghost,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space5, end = NhaSpacing.space5, bottom = NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            BellTile()
            Text(
                text = stringResource(Res.string.mobile_push_ask_title),
                style = NhaTheme.typography.sectionTitle,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.semantics { heading() },
            )
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                AskExample(Res.drawable.ic_at_sign, Res.string.mobile_push_ask_mention)
                AskExample(Res.drawable.ic_list_checks, Res.string.mobile_push_ask_task_due)
                AskExample(Res.drawable.ic_calendar, Res.string.mobile_push_ask_event_soon)
            }
            Text(
                text = stringResource(Res.string.mobile_push_ask_settings_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
        }
    }
}

/** The design's `.ico-tile.acc` at 48 dp: the bell on the accent's tint. */
@Composable
private fun BellTile() {
    val colors = NhaTheme.colors
    Box(
        modifier = Modifier.size(NhaSpacing.space12).background(colors.brandSubtle, RoundedCornerShape(NhaRadius.md)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_bell, contentDescription = null, size = NhaSpacing.space6, tint = colors.brandSubtleForeground)
    }
}

/** One kind of notification the member would get, after its icon in the accent. */
@Composable
private fun AskExample(
    icon: DrawableResource,
    text: StringResource,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.brand)
        Text(text = stringResource(text), style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
    }
}
