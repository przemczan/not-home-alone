package com.nothomealone.location.setup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Instant

/**
 * "Sharing may stop" (design 6.5): what the [phone] lacks for sharing, while the member [shares]; nothing otherwise.
 * The member changes these in Android's settings, so the screen reads the phone again each time the app comes back
 * ([recheck]), and after each Fix. Location granted by its Fix starts sharing ([startSharing]), as the steps do: the
 * app saw it revoked and sent nothing.
 */
class SharingMayStopViewModel(
    private val phone: PhoneSetup,
    shares: Flow<Boolean>,
    private val startSharing: () -> Unit,
) : ViewModel() {
    private val readiness = MutableStateFlow(phone.read())
    private val sharing = shares.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), false)
    private var fixing: Job? = null

    /** How Android names "Allow all the time", for the background row; null where the app names it itself. */
    val backgroundOption: String? = phone.backgroundOptionLabel()

    /** What is missing, the worst first. */
    val missing: StateFlow<List<MissingSetting>> =
        combine(sharing, readiness) { on, phone -> if (on) missingSettings(phone) else emptyList() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    fun recheck() {
        readiness.value = phone.read()
    }

    /** Fix on [setting]: Android's dialog or the settings screen that changes it; a second tap meanwhile does nothing. */
    fun onFix(setting: MissingSetting) {
        if (fixing?.isActive == true) return
        fixing =
            viewModelScope.launch {
                when (setting) {
                    MissingSetting.LocationPermission -> phone.requestLocation()
                    MissingSetting.LocationOff -> phone.openLocationSettings()
                    MissingSetting.Background -> phone.requestBackground()
                    MissingSetting.BatteryOptimisation -> phone.requestBatteryOptimisationOff()
                    MissingSetting.BatterySaver -> phone.openBatterySaverSettings()
                }
                recheck()
                if (setting == MissingSetting.LocationPermission && readiness.value.location && sharing.value) startSharing()
            }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/**
 * Whether this phone should send the member's positions now: signed in with edit on Location, not as a
 * [sharedDevice], and sharing with someone active, as the Sharing tab tells it ([YourSharing.on]) at each [now].
 */
fun phoneShouldShare(
    settings: Flow<LoadState<SharingSettings>>,
    members: Flow<LoadState<List<Member>>>,
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
    sharedDevice: Flow<Boolean>,
    now: Flow<Instant>,
): Flow<Boolean> {
    val access = combine(session, permission, sharedDevice) { session, permission, shared -> Access(session, permission, shared) }
    return combine(settings, members, access, now) { settings, members, access, now ->
        val me = (access.session as? SessionState.SignedIn)?.member
        val sharing = (settings as? LoadState.Content)?.data
        val family = (members as? LoadState.Content)?.data
        when {
            me == null || sharing == null || family == null -> false
            access.permission != ModulePermission.Edit || access.sharedDevice -> false
            else -> YourSharing(me, sharing, family.filter { it.id != me.id && it.state != MemberState.Removed }, canEdit = true, now).on
        }
    }.distinctUntilChanged()
}

/** Whether the member is a Child whom no Parent lets decide, once their sharing is loaded (location 0002). */
fun childWithoutControl(
    session: Flow<SessionState>,
    settings: Flow<LoadState<SharingSettings>>,
): Flow<Boolean> =
    combine(session, settings) { session, settings ->
        val me = (session as? SessionState.SignedIn)?.member
        val sharing = (settings as? LoadState.Content)?.data
        me?.role == MemberRole.Child && sharing != null && sharing.decidesOwnLocation != true
    }.distinctUntilChanged()

private data class Access(
    val session: SessionState,
    val permission: ModulePermission?,
    val sharedDevice: Boolean,
)
