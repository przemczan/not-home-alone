package com.nothomealone.calendar.ui.feed

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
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
import com.nothomealone.ui.components.CodeBox
import com.nothomealone.ui.components.CopyRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelTitle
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
        CodeBox(url, Modifier.testTag("feed-link-url"))
        CopyRow(
            text = stringResource(Res.string.calendar_feed_screen_copy),
            copies = url,
            copied = stringResource(Res.string.calendar_feed_screen_copied),
            failed = stringResource(Res.string.calendar_feed_screen_copy_failed),
            supporting = stringResource(Res.string.calendar_feed_screen_copy_hint),
        )
        OptionRow(
            text = stringResource(Res.string.calendar_feed_screen_add),
            icon = Res.drawable.ic_calendar_plus,
            onClick = onAddToCalendar,
        )
        if (noCalendarApp) PanelError(stringResource(Res.string.calendar_feed_screen_no_app), Modifier.testTag("feed-no-app"))
    }
}
