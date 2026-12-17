package com.nothomealone.calendar.ui.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.calendar.data.MadeCalendarFeedLink
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_feed_add_to_calendar
import com.nothomealone.resources.calendar_feed_address
import com.nothomealone.resources.calendar_feed_copied
import com.nothomealone.resources.calendar_feed_copy
import com.nothomealone.resources.calendar_feed_copy_failed
import com.nothomealone.resources.calendar_feed_done
import com.nothomealone.resources.calendar_feed_made_title
import com.nothomealone.resources.calendar_feed_mobile_no_calendar_app
import com.nothomealone.resources.calendar_feed_shown_once
import com.nothomealone.resources.calendar_feed_shown_once_title
import com.nothomealone.resources.calendar_feed_steps_android
import com.nothomealone.resources.calendar_feed_steps_android_name
import com.nothomealone.resources.calendar_feed_steps_title
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * The link just [made], shown this once, as the web's made-link-dialog.tsx: a blocking sheet that only Done
 * closes, not Back, a swipe down or a tap outside it (docs/mobile-app/decisions/0015). It says the link won't show
 * again, shows it to copy, and "Add to calendar" hands it as `webcal://` to the phone's calendar app; with none,
 * [noCalendarApp] says to copy it instead. Then the Android steps. [onDone] follows once the sheet is off screen,
 * where the link is forgotten.
 */
@Composable
internal fun MadeFeedLinkSheet(
    made: MadeCalendarFeedLink?,
    noCalendarApp: Boolean,
    onAddToCalendar: () -> Unit,
    onDone: () -> Unit,
    state: BottomSheetState = rememberBottomSheetState(),
) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(made != null) { if (made != null) state.expand() }
    if (made == null) return
    BottomSheet(
        state = state,
        onDismiss = onDone,
        title = stringResource(Res.string.calendar_feed_made_title),
        dismissable = false,
        modifier = Modifier.testTag("feed-made-sheet"),
        footer = {
            Button(
                text = stringResource(Res.string.calendar_feed_done),
                onClick = { scope.launch { state.hide() } },
                modifier = Modifier.fillMaxWidth().testTag("feed-made-done"),
            )
        },
    ) {
        MadeLinkBody(url = made.url, noCalendarApp = noCalendarApp, onAddToCalendar = onAddToCalendar)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MadeLinkBody(
    url: String,
    noCalendarApp: Boolean,
    onAddToCalendar: () -> Unit,
) {
    val colors = NhaTheme.colors
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var copied by remember(url) { mutableStateOf(false) }
    var copyFailed by remember(url) { mutableStateOf(false) }
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        Alert(
            title = stringResource(Res.string.calendar_feed_shown_once_title),
            text = stringResource(Res.string.calendar_feed_shown_once),
            variant = AlertVariant.Warning,
        )
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            Text(text = stringResource(Res.string.calendar_feed_address), style = NhaTheme.typography.label, color = colors.foreground)
            val shape = RoundedCornerShape(NhaRadius.md)
            SelectionContainer {
                Text(
                    text = url,
                    style = NhaTheme.typography.mono,
                    color = colors.foreground,
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .background(colors.muted, shape)
                            .border(NhaBorderWidth.borderWidth, colors.border, shape)
                            .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2Point5)
                            .testTag("feed-made-url"),
                )
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            ) {
                Button(
                    text = stringResource(if (copied) Res.string.calendar_feed_copied else Res.string.calendar_feed_copy),
                    onClick = {
                        scope.launch {
                            try {
                                clipboard.setClipEntry(plainTextClipEntry(url))
                                copied = true
                                copyFailed = false
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (_: Exception) {
                                copyFailed = true
                            }
                        }
                    },
                    variant = ButtonVariant.Secondary,
                    leadingIcon = if (copied) Res.drawable.ic_check else Res.drawable.ic_copy,
                    modifier = Modifier.testTag("feed-made-copy"),
                )
                Button(
                    text = stringResource(Res.string.calendar_feed_add_to_calendar),
                    onClick = onAddToCalendar,
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_calendar,
                    modifier = Modifier.testTag("feed-made-add"),
                )
            }
            if (copyFailed) {
                Alert(text = stringResource(Res.string.calendar_feed_copy_failed), variant = AlertVariant.Danger)
            }
            if (noCalendarApp) {
                Alert(text = stringResource(Res.string.calendar_feed_mobile_no_calendar_app), modifier = Modifier.testTag("feed-no-app"))
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(colors.borderSubtle))
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
            Text(
                text = stringResource(Res.string.calendar_feed_steps_title),
                style = NhaTheme.typography.cardTitle,
                color = colors.foreground,
                modifier = Modifier.semantics { heading() },
            )
            Column(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .background(colors.muted, RoundedCornerShape(NhaRadius.md))
                        .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
            ) {
                Text(
                    text = stringResource(Res.string.calendar_feed_steps_android_name),
                    style = NhaTheme.typography.label,
                    color = colors.foreground,
                )
                Text(
                    text = stringResource(Res.string.calendar_feed_steps_android),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                )
            }
        }
    }
}
