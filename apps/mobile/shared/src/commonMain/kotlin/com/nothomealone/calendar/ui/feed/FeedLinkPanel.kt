package com.nothomealone.calendar.ui.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_feed_screen_add
import com.nothomealone.resources.calendar_feed_screen_copied
import com.nothomealone.resources.calendar_feed_screen_copy
import com.nothomealone.resources.calendar_feed_screen_copy_failed
import com.nothomealone.resources.calendar_feed_screen_copy_hint
import com.nothomealone.resources.calendar_feed_screen_link_once
import com.nothomealone.resources.calendar_feed_screen_link_title
import com.nothomealone.resources.calendar_feed_screen_no_app
import com.nothomealone.resources.calendar_feed_screen_saved
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * The link just made at [url], shown this once: only the wide button closes the panel, through [onSaved], where the
 * link is forgotten. It is copied, or handed to the phone's calendar app; with none, [noCalendarApp] says to copy it.
 */
@Composable
internal fun feedLinkPanel(
    url: String,
    noCalendarApp: Boolean,
    onAddToCalendar: () -> Unit,
    onSaved: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.calendar_feed_screen_link_title)
    return DockPanel(
        key = "feed-link",
        title = title,
        onClose = {},
        locked = true,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.calendar_feed_screen_saved),
                onClick = onSaved,
                modifier = Modifier.testTag("feed-link-saved"),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.calendar_feed_screen_link_once))
        LinkBox(url)
        CopyRow(url)
        OptionRow(
            text = stringResource(Res.string.calendar_feed_screen_add),
            icon = Res.drawable.ic_calendar_plus,
            onClick = onAddToCalendar,
        )
        if (noCalendarApp) PanelError(stringResource(Res.string.calendar_feed_screen_no_app), Modifier.testTag("feed-no-app"))
    }
}

@Composable
private fun LinkBox(url: String) {
    SelectionContainer {
        Text(
            text = url,
            style = NhaTheme.typography.mono,
            color = NhaTheme.colors.foreground,
            modifier =
                Modifier
                    .padding(horizontal = DesignLook.sidePadding)
                    .fillMaxWidth()
                    .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
                    .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3)
                    .testTag("feed-link-url"),
        )
    }
}

@Composable
private fun CopyRow(url: String) {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var copied by remember(url) { mutableStateOf<Boolean?>(null) }
    OptionRow(
        text = stringResource(if (copied == true) Res.string.calendar_feed_screen_copied else Res.string.calendar_feed_screen_copy),
        icon = if (copied == true) Res.drawable.ic_check else Res.drawable.ic_copy,
        supporting = stringResource(Res.string.calendar_feed_screen_copy_hint),
        onClick = {
            scope.launch {
                copied =
                    try {
                        clipboard.setClipEntry(plainTextClipEntry(url))
                        true
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        false
                    }
            }
        },
    )
    if (copied == false) PanelError(stringResource(Res.string.calendar_feed_screen_copy_failed))
}
