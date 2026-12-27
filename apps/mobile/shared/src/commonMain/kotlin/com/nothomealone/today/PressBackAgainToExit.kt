package com.nothomealone.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_today_press_back_again
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString

/**
 * Leaving the app takes two Backs (docs/mobile-app/decisions/0035): the first says so on [snackbar], and while that
 * shows nothing here takes Back, so the second goes to the system. Call it before the screen's dock, whose layers
 * close first. A screen still fading in or out doesn't ask, nor does a phone where Back never leaves an app
 * ([systemBackLeavesApp]).
 */
@Composable
internal fun PressBackAgainToExit(snackbar: SnackbarHostState) {
    if (!systemBackLeavesApp) return
    val scope = rememberCoroutineScope()
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    var asked by remember { mutableStateOf(false) }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = !asked && lifecycle == Lifecycle.State.RESUMED,
        onBackCompleted = {
            asked = true
            scope.launch {
                try {
                    snackbar.show(getString(Res.string.mobile_today_press_back_again))
                } finally {
                    asked = false
                }
            }
        },
    )
}

/** Whether the system's own Back leaves the app: Android's does, and iOS has none. */
internal expect val systemBackLeavesApp: Boolean
