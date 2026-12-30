package com.nothomealone.location.setup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.PhoneLocationState
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlin.time.Instant

/**
 * "Sharing may stop": what the [phone] lacks for sending, while it [shouldSend]; nothing otherwise. The member
 * changes these in the set-up's steps or the phone's settings, so the screen reads the phone again each time it comes back
 * ([recheck]).
 */
class SharingMayStopViewModel(
    private val phone: PhoneSetup,
    shouldSend: Flow<Boolean>,
    phoneLocation: PhoneLocationMonitor,
) : ViewModel() {
    private val readiness = MutableStateFlow(phone.read())
    private val sending = shouldSend.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), false)

    /** How Android names "Allow all the time", for the background row; null where the app names it itself. */
    val backgroundOption: String? = phone.backgroundOptionLabel()

    val words: SetupWords = phone.words

    /** Whether Location is granted to the app, whoever shares. */
    val locationAllowed: StateFlow<Boolean> =
        readiness
            .map { it.location }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), readiness.value.location)

    /** What is missing, the worst first. */
    val missing: StateFlow<List<MissingSetting>> =
        combine(sending, readiness) { on, phone -> if (on) missingSettings(phone) else emptyList() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    /**
     * Whether the phone's Location is off, whoever shares, as it is switched: also over the open map, where the app never
     * went away. The phone is read again with it.
     */
    val locationOff: StateFlow<Boolean> =
        phoneLocation.state
            .onEach { recheck() }
            .map { it == PhoneLocationState.LocationOff }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), false)

    fun recheck() {
        readiness.value = phone.read()
    }

    /** Fix on [setting]: the set-up, which explains each step ([openSteps]), or the phone's settings for what has no step. */
    fun onFix(
        setting: MissingSetting,
        openSteps: () -> Unit,
    ) = when (setting) {
        MissingSetting.LocationPermission, MissingSetting.Background, MissingSetting.BatteryOptimisation -> openSteps()
        MissingSetting.LocationOff -> phone.openLocationSettings()
        MissingSetting.PreciseLocation, MissingSetting.BackgroundRefresh -> phone.openAppSettings()
        MissingSetting.BatterySaver -> phone.openBatterySaverSettings()
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/**
 * Whether this phone should send for anything the one location switch covers, which is on for the member of
 * [sharing]: someone sees them, or their reminders or integrations need it ([otherUses], read only while nobody does).
 * False without the switch.
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun phoneShouldSendForAnyUse(
    sharing: Flow<YourSharing?>,
    otherUses: Flow<Boolean>,
): Flow<Boolean> =
    sharing
        .map { yours -> yours?.takeIf { it.hasSwitch && it.mode == YourLocationMode.On }?.let { SwitchedOn(someoneSees = it.on) } }
        .distinctUntilChanged()
        .flatMapLatest { on ->
            when {
                on == null -> flowOf(false)
                on.someoneSees -> flowOf(true)
                else -> otherUses
            }
        }.distinctUntilChanged()

private data class SwitchedOn(
    val someoneSees: Boolean,
)

/**
 * The member's own sharing at each [now] while this phone may send for them: signed in with edit on Location, not as a
 * [sharedDevice]. Null otherwise, and until all of it is known.
 */
fun sharingFromThisPhone(
    settings: Flow<LoadState<SharingSettings>>,
    members: Flow<LoadState<List<Member>>>,
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
    sharedDevice: Flow<Boolean>,
    now: Flow<Instant>,
): Flow<YourSharing?> {
    val access = combine(session, permission, sharedDevice) { session, permission, shared -> Access(session, permission, shared) }
    return combine(settings, members, access, now) { settings, members, access, now ->
        val me = (access.session as? SessionState.SignedIn)?.member
        val sharing = (settings as? LoadState.Content)?.data
        val family = (members as? LoadState.Content)?.data
        when {
            me == null || sharing == null || family == null -> null
            access.permission != ModulePermission.Edit || access.sharedDevice -> null
            else -> YourSharing(me, sharing, family.filter { it.id != me.id && it.state != MemberState.Removed }, canEdit = true, now)
        }
    }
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
