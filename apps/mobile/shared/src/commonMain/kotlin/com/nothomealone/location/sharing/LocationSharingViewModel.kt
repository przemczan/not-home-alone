package com.nothomealone.location.sharing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.LocationSwitchChange
import com.nothomealone.location.data.SharingChange
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.time.nowEachMinute
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Your location on the family map: the member's own sharing on, paused or off, who sees them, "Share for
 * a while", whom their check-ins go to, and their history, as the web's Sharing page changes them. A change of
 * the settings shows at once while it is saved and goes back if the server refuses it. Once the server accepts a
 * change that turns the member's sharing on, [SharingNotice.SwitchedOn] says so, so the phone starts sending; one that
 * leaves it not on, a pause, a stop or nobody left to see them, goes to [switchedOff] at once, so the phone stops.
 * Times are on the phone's clock in [timeZone].
 *
 * With the one location switch ([YourSharing.hasSwitch]), nothing here turns location on: what needs it on only asks to,
 * with [SharingNotice.AskToTurnOn], and saves nothing. Undo right after turning off is the one exception.
 */
class LocationSharingViewModel(
    private val repository: LocationRepository,
    members: MembersRepository,
    session: StateFlow<SessionState>,
    /** The member's permission on Location; null until known, when the panel is drawn as for edit. */
    permission: Flow<ModulePermission?>,
    private val clock: Clock,
    private val timeZone: TimeZone,
    /** Undo turned location on again: the phone finds out whether it has something to send for. */
    private val turnedOnAgain: () -> Unit = {},
    private val switchedOff: SharingSwitchedOff,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<SharingNotice>(Channel.BUFFERED)

    /** What the map tells the member once, or does once, such as closing a panel. */
    val notices: Flow<SharingNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<LocationSharingUiState> =
        combine(
            combine(repository.sharing, members.members, session, permission, ::YourSharingSources),
            nowEachMinute(clock),
            local,
        ) { loaded, now, local ->
            LocationSharingUiState(
                sharing = loaded.yourSharing(now, local.saving),
                busy = local.working,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationSharingUiState())

    /** The member has the one location switch. */
    val hasSwitch: Boolean get() = shown?.hasSwitch == true

    private val shown: YourSharing?
        get() = (uiState.value.sharing as? LoadState.Content)?.data

    /** "Try again" and coming back to the map: the settings and the family that names them. */
    suspend fun refresh() = repository.refreshSharing()

    /** A switch of "Who sees you" turned to [on] for [memberId]. */
    fun onShareWith(
        memberId: String,
        on: Boolean,
    ) {
        if (on && shown.isOff) return askToTurnOn(TurnOnFor.Person(memberId))
        change { copy(shareWith = toggled(shareWith, memberId, on)) }
    }

    /** Save on "Check-ins go to"; the panel closes once it is saved ([SharingNotice.CheckInRecipientsSaved]). */
    fun onCheckInRecipients(memberIds: List<String>) =
        change(done = SharingNotice.CheckInRecipientsSaved) { copy(checkInRecipients = memberIds) }

    /** "Pause until …", from on or off; the panel closes once it is saved ([SharingNotice.Paused]). */
    fun onPause(
        length: PauseLength,
        time: LocalTime,
    ) {
        // Counted from now, not from when the panel opened: a time that passed meanwhile is tomorrow's.
        val until = pauseEnd(length, time, clock.now(), timeZone)
        change(done = SharingNotice.Paused, switchTo = LocationSwitchChange.Paused(until)) { copy(stopped = false, pausedUntil = until) }
    }

    /** On in Your location's control: a pause ends now, and sharing that was off goes on again. */
    fun onTurnOn() {
        if (hasSwitch) return askToTurnOn(TurnOnFor.Switch)
        change { copy(stopped = false, pausedUntil = null) }
    }

    /**
     * Off in Your location's control, at once without a confirm; its snackbar's Undo puts it back ([onUndoStop]). Off
     * while off already changes nothing, so no Undo turns sharing on that was off.
     */
    fun onStop() {
        val before = shown ?: return
        if (before.stopped) return
        change(done = SharingNotice.Stopped(pausedBefore = before.pausedUntil), switchTo = LocationSwitchChange.Off) {
            copy(stopped = true, pausedUntil = null)
        }
    }

    /** Undo on "Location off": sharing as before, or paused until the same moment if it is still ahead. */
    fun onUndoStop(pausedBefore: Instant?) {
        val sharing = shown ?: return
        val pausedUntil = pausedBefore?.takeIf { it > clock.now() }
        // Exactly whom it was on for: turning off changed neither the people nor the shares for a while.
        val switchTo =
            pausedUntil?.let(LocationSwitchChange::Paused)
                ?: LocationSwitchChange.On(sharing.settings.shareWith, sharing.temporaryShares.map { it.id })
        change(switchTo = switchTo) { copy(stopped = false, pausedUntil = pausedUntil) }
    }

    /** "Share with …" on "Share for a while"; the panel closes once it is made ([SharingNotice.SharedForAWhile]). */
    fun onShareForAWhile(
        memberIds: List<String>,
        length: ShareLength,
        time: LocalTime,
    ) {
        val before = shown ?: return
        if (memberIds.isEmpty()) return
        val until = shareEnd(length, time, clock.now(), timeZone)
        if (before.hasSwitch && before.mode != YourLocationMode.On) return askToTurnOn(TurnOnFor.Share(memberIds, until))
        run {
            val share = repository.shareForAWhile(memberIds, until)
            noticeChannel.send(SharingNotice.SharedForAWhile)
            if (!before.on && before.with(share).on) noticeChannel.send(before.someoneSeesAgain)
        }
    }

    /**
     * The switch of someone who sees the member only for a while, turned off. A share is ended whole, so the others in
     * it get one of their own until the same end first, and never lose sight of the member. The last one to see the
     * member switches sharing off. While the one switch is off, the others get none: a new share could turn location on
     * ([location 0012](docs/location/decisions/0012-one-location-switch.md#older-apps-and-other-sides)).
     */
    fun onStopSharingForAWhile(memberId: String) {
        val before = shown ?: return
        run {
            before.temporaryShares.filter { memberId in it.memberIds }.forEach { share ->
                val stay = before.others.map { it.id }.filter { it in share.memberIds && it != memberId }
                if (stay.isNotEmpty() && !before.isOff) repository.shareForAWhile(stay, share.until)
                repository.endTemporaryShare(share.id)
            }
            if (before.on && !before.notForAWhile(memberId).on) switchedOff.switchedOff(pausedUntil = null)
        }
    }

    /**
     * Saves the settings with [edit] made, shown at once while saving; [done] tells the map once it is saved. A
     * change waits for none other, as each is the settings whole, read when it is made. One that moves the member's
     * location between on, paused and off is saved as [switchTo] where there is the one switch.
     */
    private fun change(
        done: SharingNotice? = null,
        switchTo: LocationSwitchChange? = null,
        edit: SharingChange.() -> SharingChange,
    ) {
        val before = shown ?: return
        if (local.value.working) return
        val change = before.changed(edit)
        local.update { it.copy(saving = change) }
        run(onEnd = { local.update { it.copy(saving = null) } }) {
            val movesSwitch = switchTo != null && before.hasSwitch
            if (movesSwitch) repository.changeSwitch(switchTo) else repository.changeSharing(change)
            done?.let { noticeChannel.send(it) }
            val after = before.with(change)
            when {
                movesSwitch -> if (after.mode == YourLocationMode.On) turnedOnAgain() else switchedOff.switchedOff(after.pausedUntil)

                !before.on && after.on -> noticeChannel.send(before.someoneSeesAgain)

                // Off from on, or a pause that is new or ends at another time: the phone stops, and wakes when it ends.
                !after.on && (before.on || after.pausedUntil != before.pausedUntil) -> switchedOff.switchedOff(after.pausedUntil)
            }
        }
    }

    private fun askToTurnOn(turnOnFor: TurnOnFor) {
        noticeChannel.trySend(SharingNotice.AskToTurnOn(turnOnFor))
    }

    /** Runs [work] while the controls wait; a failure is told as [SharingNotice.Failed]. */
    private fun run(
        onEnd: () -> Unit = {},
        work: suspend () -> Unit,
    ) {
        if (local.value.working) return
        local.update { it.copy(working = true) }
        viewModelScope.launch {
            try {
                work()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(SharingNotice.Failed(exception))
            } finally {
                onEnd()
                local.update { it.copy(working = false) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The one switch is off, so choosing someone asks to turn it on. */
private val YourSharing?.isOff: Boolean get() = this != null && hasSwitch && mode == YourLocationMode.Off

/** What tells that someone sees the member again, who nobody saw before. */
private val YourSharing.someoneSeesAgain: SharingNotice
    get() = if (hasSwitch) SharingNotice.SomeoneSeesAgain else SharingNotice.SwitchedOn

private data class LocalState(
    /** A change of the settings on its way, shown as made. */
    val saving: SharingChange? = null,
    /** Something sent and not answered yet: the controls wait. */
    val working: Boolean = false,
)

data class LocationSharingUiState(
    val sharing: LoadState<YourSharing> = LoadState.Loading,
    /** A change is on its way: the controls wait for it. */
    val busy: Boolean = false,
)

/** What the map tells the member once about their own sharing, or does once. */
sealed interface SharingNotice {
    /** The server accepted a change that turned the member's sharing on: the phone starts sending. */
    data object SwitchedOn : SharingNotice

    /**
     * With the one switch, on already: someone sees the member whom nobody saw before, so the phone sends, after the
     * steps it still needs for every use.
     */
    data object SomeoneSeesAgain : SharingNotice

    /** With the one switch: this needs location on, so the member is asked to turn it on; nothing is saved yet. */
    data class AskToTurnOn(
        val turnOnFor: TurnOnFor,
    ) : SharingNotice

    /** The pause is saved: its panel closes. */
    data object Paused : SharingNotice

    /** Whom check-ins go to is saved: its panel closes. */
    data object CheckInRecipientsSaved : SharingNotice

    /** "Location off", with Undo back to sharing, or to the pause until [pausedBefore] if it is still ahead. */
    data class Stopped(
        val pausedBefore: Instant?,
    ) : SharingNotice

    /** The temporary share is made: its panel closes. */
    data object SharedForAWhile : SharingNotice

    /** The server refused, or couldn't be reached: the change shows as before. */
    data class Failed(
        val cause: Exception,
    ) : SharingNotice
}
