package com.nothomealone.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.applock.AppLock
import com.nothomealone.applock.AppLockState
import com.nothomealone.applock.LockAgain
import com.nothomealone.applock.RecentApps
import com.nothomealone.applock.UnlockResult
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** The app lock in Settings: a setting of this phone, for every member (docs/mobile-app/decisions/0043). */
class AppLockSettingViewModel(
    private val appLock: AppLock,
    private val recentApps: RecentApps,
) : ViewModel() {
    /** Null where the app lock isn't offered. */
    val setting: StateFlow<AppLockSetting?> =
        appLock.state
            .map(::settingOf)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), settingOf(appLock.state.value))

    private val failures = Channel<Unit>(Channel.CONFLATED)

    /** Each time switching it on or off failed, which a cancel isn't. */
    val switchFailures: Flow<Unit> = failures.receiveAsFlow()

    /** Switches it [on] or off, once the member unlocked the prompt under [promptTitle]. */
    fun onSwitched(
        on: Boolean,
        promptTitle: String,
    ) {
        viewModelScope.launch { if (appLock.switch(on, promptTitle) == UnlockResult.Failed) failures.send(Unit) }
    }

    fun onLockAgainChosen(lockAgain: LockAgain) {
        viewModelScope.launch { appLock.lockAgain(lockAgain) }
    }

    fun onOpenPhoneSettings() {
        appLock.openScreenLockSettings?.invoke()
    }

    /** The member may have set a screen lock, or removed it, while the app was away. */
    fun lookForScreenLock() = appLock.lookForScreenLock()

    private fun settingOf(state: AppLockState): AppLockSetting? =
        AppLockSetting(
            lockAgain = state.lockAgain,
            hasScreenLock = state.hasScreenLock,
            opensPhoneSettings = appLock.openScreenLockSettings != null,
            blocksScreenshots = recentApps.hidingBlocksScreenshots,
        ).takeIf { appLock.isOffered }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class AppLockSetting(
    /** When it locks again; null while it is off. */
    val lockAgain: LockAgain? = null,
    /** Whether the phone has a screen lock, without which the app lock can't be switched. */
    val hasScreenLock: Boolean = true,
    /** Whether the app may open the phone's settings, where a screen lock is set. */
    val opensPhoneSettings: Boolean = true,
    /** Whether screenshots of the app don't work while it is on. */
    val blocksScreenshots: Boolean = false,
)
