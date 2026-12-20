package com.nothomealone.location.sharing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.SharingChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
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
 * The Sharing tab (design 3): the member's own sharing, whom they share with, a pause or a stop, "Share my location
 * for a while", whom their check-ins go to, and their history, as the web's Sharing page changes them. A change of
 * the settings shows at once while it is saved and goes back if the server refuses it. Once the server accepts a
 * change that turns the member's sharing on, [SharingNotice.SwitchedOn] says so, so the phone starts sending.
 * Times are on the phone's clock in [timeZone].
 */
class LocationSharingViewModel(
    private val repository: LocationRepository,
    members: MembersRepository,
    session: StateFlow<SessionState>,
    /** The member's permission on Location; null until known, when the tab is drawn as for edit. */
    permission: Flow<ModulePermission?>,
    private val clock: Clock,
    private val timeZone: TimeZone,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<SharingNotice>(Channel.BUFFERED)

    /** What the tab tells the member once, or does once, such as closing a sheet. */
    val notices: Flow<SharingNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<LocationSharingUiState> =
        combine(
            combine(repository.sharing, members.members, session, permission, ::Loaded),
            nowEachMinute(clock),
            local,
        ) { loaded, now, local ->
            LocationSharingUiState(
                sharing = loaded.yourSharing(now, local.saving),
                busy = local.working,
                askingToDeleteHistory = local.askingToDeleteHistory,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationSharingUiState())

    private val shown: YourSharing?
        get() = (uiState.value.sharing as? LoadState.Content)?.data

    /** Pull to refresh, "Try again" and coming back to the tab: the settings and the family that names them. */
    suspend fun refresh() = repository.refreshSharing()

    /** A switch of "Who sees you" turned to [on] for [memberId]. */
    fun onShareWith(
        memberId: String,
        on: Boolean,
    ) = change { copy(shareWith = toggled(shareWith, memberId, on)) }

    /** A check-in recipient chip picked or not. */
    fun onCheckInRecipient(
        memberId: String,
        picked: Boolean,
    ) = change { copy(checkInRecipients = toggled(checkInRecipients, memberId, picked)) }

    /** "Pause until …" in the pause sheet; the sheet closes once it is saved ([SharingNotice.Paused]). */
    fun onPause(
        length: PauseLength,
        time: LocalTime,
    ) {
        // Counted from now, not from when the sheet opened: a time that passed meanwhile is tomorrow's.
        val until = pauseEnd(length, time, clock.now(), timeZone)
        change(done = SharingNotice.Paused) { copy(pausedUntil = until) }
    }

    /** "Resume sharing": the pause ends now. */
    fun onResume() = change { copy(pausedUntil = null) }

    /** "Stop sharing", at once without a confirm; its snackbar's Undo puts it back ([onUndoStop]). */
    fun onStop() {
        val before = shown ?: return
        change(done = SharingNotice.Stopped(pausedBefore = before.pausedUntil)) { copy(stopped = true, pausedUntil = null) }
    }

    /** Undo on "You stopped sharing": sharing as before, or paused until the same moment if it is still ahead. */
    fun onUndoStop(pausedBefore: Instant?) = change { copy(stopped = false, pausedUntil = pausedBefore?.takeIf { it > clock.now() }) }

    /** "Share again" after a stop. */
    fun onShareAgain() = change { copy(stopped = false) }

    /** "Share with …" in the share-for-a-while sheet; the sheet closes once it is made ([SharingNotice.SharedForAWhile]). */
    fun onShareForAWhile(
        memberIds: List<String>,
        length: ShareLength,
        time: LocalTime,
    ) {
        val before = shown ?: return
        if (memberIds.isEmpty()) return
        val until = shareEnd(length, time, clock.now(), timeZone)
        run {
            val share = repository.shareForAWhile(memberIds, until)
            noticeChannel.send(SharingNotice.SharedForAWhile)
            if (!before.on && before.with(share).on) noticeChannel.send(SharingNotice.SwitchedOn)
        }
    }

    /** "End" on one of the member's temporary shares. */
    fun onEndTemporaryShare(shareId: String) = run { repository.endTemporaryShare(shareId) }

    /** "Delete my history": asks first (design 3.5). */
    fun onDeleteHistory() = local.update { it.copy(askingToDeleteHistory = true) }

    fun onDeleteHistoryDismissed() = local.update { it.copy(askingToDeleteHistory = false) }

    /** "Delete history" in the confirm: every position kept for the member goes, their newest too. */
    fun onDeleteHistoryConfirmed() {
        val me = shown?.me ?: return
        // While a save still runs the confirm stays open, rather than close on a delete never sent.
        if (local.value.working) return
        local.update { it.copy(askingToDeleteHistory = false) }
        run {
            repository.deleteHistory(me.id)
            noticeChannel.send(SharingNotice.HistoryDeleted)
        }
    }

    /**
     * Saves the settings with [edit] made, shown at once while saving; [done] tells the tab once it is saved. A
     * change waits for none other, as each is the settings whole, read when it is made.
     */
    private fun change(
        done: SharingNotice? = null,
        edit: SharingChange.() -> SharingChange,
    ) {
        val before = shown ?: return
        if (local.value.working) return
        val change = before.changed(edit)
        local.update { it.copy(saving = change) }
        run(onEnd = { local.update { it.copy(saving = null) } }) {
            repository.changeSharing(change)
            done?.let { noticeChannel.send(it) }
            if (!before.on && before.with(change).on) noticeChannel.send(SharingNotice.SwitchedOn)
        }
    }

    /** Runs [work] while the tab is busy; a failure is told as [SharingNotice.Failed]. */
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

/** What the tab draws from, once each is in. */
private data class Loaded(
    val settings: LoadState<SharingSettings>,
    val members: LoadState<List<Member>>,
    val session: SessionState,
    val permission: ModulePermission?,
) {
    /**
     * The member's sharing at [now], with [saving] shown as made; loading until the settings, the family and the
     * session are in, and failing as the first of them that failed.
     */
    fun yourSharing(
        now: Instant,
        saving: SharingChange?,
    ): LoadState<YourSharing> {
        val me = (session as? SessionState.SignedIn)?.member
        return when {
            settings is LoadState.Error -> {
                LoadState.Error(settings.cause)
            }

            members is LoadState.Error -> {
                LoadState.Error(members.cause)
            }

            settings is LoadState.Content && members is LoadState.Content && me != null -> {
                val yours =
                    YourSharing(
                        me = me,
                        settings = settings.data,
                        others =
                            members.data.filter {
                                it.id != me.id && it.state != MemberState.Removed && it.id in settings.data.membersWithAccess
                            },
                        canEdit = permission != ModulePermission.View,
                        now = now,
                    )
                LoadState.Content(saving?.let(yours::with) ?: yours, settings.loadedAt, settings.staleError)
            }

            else -> {
                LoadState.Loading
            }
        }
    }
}

private data class LocalState(
    /** A change of the settings on its way, shown as made. */
    val saving: SharingChange? = null,
    /** Something sent and not answered yet: the tab's controls wait. */
    val working: Boolean = false,
    val askingToDeleteHistory: Boolean = false,
)

data class LocationSharingUiState(
    val sharing: LoadState<YourSharing> = LoadState.Loading,
    /** A change is on its way: the controls wait for it. */
    val busy: Boolean = false,
    /** "Delete your location history?" is asked (design 3.5). */
    val askingToDeleteHistory: Boolean = false,
)

/** What the Sharing tab tells the member once, or does once. */
sealed interface SharingNotice {
    /** The server accepted a change that turned the member's sharing on: the phone starts sending. */
    data object SwitchedOn : SharingNotice

    /** The pause is saved: its sheet closes. */
    data object Paused : SharingNotice

    /** "You stopped sharing", with Undo back to sharing, or to the pause until [pausedBefore] if it is still ahead. */
    data class Stopped(
        val pausedBefore: Instant?,
    ) : SharingNotice

    /** The temporary share is made: its sheet closes. */
    data object SharedForAWhile : SharingNotice

    /** "Your location history is deleted." */
    data object HistoryDeleted : SharingNotice

    /** The server refused, or couldn't be reached: the change shows as before. */
    data class Failed(
        val cause: Exception,
    ) : SharingNotice
}
