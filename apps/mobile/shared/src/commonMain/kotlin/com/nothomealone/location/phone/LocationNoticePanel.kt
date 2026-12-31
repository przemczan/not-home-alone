package com.nothomealone.location.phone

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.applock.coveredByAppLock
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.location.setup.SetupWords
import com.nothomealone.location.setup.androidSetupWords
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_notice_got_it
import com.nothomealone.resources.location_phone_notice_parent_decides
import com.nothomealone.resources.location_phone_notice_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Opens the one-time notice over any screen when [notice] says it is due, but not while the app lock covers the screens;
 * the shell draws it.
 */
@Composable
fun LocationNoticeSlot(
    notice: LocationNotice = koinInject(),
    phone: PhoneSetup = koinInject(),
) {
    val names by notice.parentNames.collectAsStateWithLifecycle(null)
    val scope = rememberCoroutineScope()
    val covered = coveredByAppLock()
    // Open already when the app locks, it stays.
    var opened by remember { mutableStateOf(false) }
    LaunchedEffect(names != null, covered) { opened = names != null && (opened || !covered) }
    LocationNoticeOverScreen(names = names.takeIf { opened }, onGotIt = { scope.launch { notice.shown() } }, words = phone.words)
}

/** The notice as drawn, open while [names], the Parents who see the Child, are given. */
@Composable
internal fun LocationNoticeOverScreen(
    names: List<String>?,
    onGotIt: () -> Unit,
    words: SetupWords = androidSetupWords,
) {
    // The panel keeps its words while it sinks.
    var drawn by remember { mutableStateOf(names) }
    names?.let { drawn = it }
    val shown = drawn ?: return
    PanelOverScreen(panel = locationNoticePanel(shown, words, onGotIt), open = names != null, onGone = { drawn = null })
}

/** Only "Got it" closes it: Back, a swipe down and a tap outside don't, so the Child reads it. */
@Composable
private fun locationNoticePanel(
    names: List<String>,
    words: SetupWords,
    onGotIt: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.location_phone_notice_title)
    val listed = joinNames(names) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }
    return DockPanel(
        key = "location-notice",
        title = title,
        onClose = onGotIt,
        locked = true,
        row = { DockButtonRow(text = stringResource(Res.string.location_phone_notice_got_it), onClick = onGotIt, hasCross = false) },
    ) {
        PanelTitle(title)
        PanelText(stringResource(words.noticeBody, listed))
        PanelText(stringResource(Res.string.location_phone_notice_parent_decides))
    }
}
