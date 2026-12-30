package com.nothomealone.location.reminders

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.setup.PhoneSetup
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * The member's own reminders at a place (docs/location/reminders.md): the list with the family it is about, its [form],
 * and what is done at once, each told in [notices]. Undo restores what was deleted or cleared.
 */
class RemindersViewModel(
    private val repository: RemindersRepository,
    private val locationRepository: LocationRepository,
    family: Flow<ReminderFamily>,
    private val sending: SendingWithoutSharing,
    phone: PhoneSetup,
) : ViewModel() {
    private val busy = MutableStateFlow(false)
    private val linkChecked = MutableStateFlow(false)
    private val noticeChannel = Channel<RemindersNotice>(Channel.BUFFERED)

    val notices: Flow<RemindersNotice> = noticeChannel.receiveAsFlow()

    val form = ReminderFormModel(repository, sending, phone, viewModelScope)

    val uiState: StateFlow<RemindersUiState> =
        combine(repository.reminders, family, busy, linkChecked) { reminders, family, busy, linkChecked ->
            RemindersUiState(
                // Its rows name places and people, so it shows once those are in, or can't be.
                reminders = if (family.waiting && reminders is LoadState.Content) LoadState.Loading else reminders,
                family = family,
                canSend = sending.canSend,
                busy = busy,
                linkChecked = linkChecked,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), RemindersUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() {
        locationRepository.refreshPlaces()
        locationRepository.refreshMembersOnMap()
        repository.refresh()
    }

    /** Opened from a link to one reminder: only a list loaded since can say that it is gone. */
    fun onOpenedFromLink() {
        if (linkChecked.value) return
        viewModelScope.launch {
            repository.refresh()
            linkChecked.value = true
        }
    }

    fun onDelete(reminder: Reminder) =
        run {
            repository.delete(reminder.id)
            noticeChannel.send(RemindersNotice.Deleted(reminder))
        }

    /** Clear on "Already reminded". */
    fun onClear() {
        val came =
            uiState.value.list
                ?.reminders
                .orEmpty()
                .filter { it.group == ReminderGroup.Came }
        if (came.isEmpty()) return
        run {
            came.forEach { repository.delete(it.id) }
            noticeChannel.send(RemindersNotice.Cleared(came.map { it.id }))
        }
    }

    /** Undo on a delete or a clear. */
    fun onRestore(reminderIds: List<String>) = run { reminderIds.forEach { repository.restore(it) } }

    fun onSetAgain(reminder: Reminder) =
        run {
            repository.setAgain(reminder.id)
            noticeChannel.send(RemindersNotice.SetAgain)
        }

    /** The switch "Use my location for my own reminders", saved at once. */
    fun onUseOwnLocation(on: Boolean) {
        val needing = uiState.value.needingLocation
        run {
            repository.useOwnLocation(on)
            noticeChannel.send(if (on) RemindersNotice.OwnLocationOn else RemindersNotice.OwnLocationOff(needing))
        }
    }

    /** Runs [work] while the controls wait; a failure is told as [RemindersNotice.Failed]. */
    private fun run(work: suspend () -> Unit) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                work()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(RemindersNotice.Failed(exception))
            } finally {
                busy.value = false
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private val ReminderFamily.waiting: Boolean get() = !failed && (places == null || onMap == null || yourLocation == null)

data class RemindersUiState(
    val reminders: LoadState<ReminderList> = LoadState.Loading,
    val family: ReminderFamily = ReminderFamily(),
    /** Whether this phone can send its location for own reminders ([SendingWithoutSharing]). */
    val canSend: Boolean = false,
    /** A change is on its way: the controls wait for it. */
    val busy: Boolean = false,
    /** The list was loaded since a link opened it, so a reminder it lacks is gone. */
    val linkChecked: Boolean = false,
) {
    val list: ReminderList? get() = (reminders as? LoadState.Content)?.data

    /**
     * The offer and the switch for the member's own reminders alone are for whoever may use them, on a phone that can
     * send, and only on a server older than the one location switch.
     */
    val offersOwnLocation: Boolean
        get() = canSend && family.yourLocation?.hasSwitch == false && list?.ownLocation?.let { it.blockedBy == null } == true

    /** The member's one location switch; null without it. */
    val location: RemindersLocation? get() = remindersLocationOf(family, list)

    /** The reminders that wait for the member's location, which their one switch has off or paused. */
    val waitingForLocation: List<Reminder>
        get() = if (location == null) emptyList() else list?.reminders.orEmpty().filter { it.waitsForOwnLocation }

    /** What puts a reminder right that waits for the member's location; null where that can't be done here. */
    internal val ownLocationFix: ReminderFix?
        get() =
            when {
                offersOwnLocation -> ReminderFix.UseOwnLocation
                location?.mayTurnOn == true -> ReminderFix.TurnOnOwnLocation
                else -> null
            }

    /** How many reminders set need the member's own location. */
    val needingLocation: Int
        get() = list?.reminders.orEmpty().count { it.memberId == family.meId && it.needsOwnLocation }

    /** The reminders this phone sends the member's location for even while they don't share: none while the switch is off. */
    val sendsFor: Int get() = if (offersOwnLocation && list?.ownLocation?.on == true) needingLocation else 0

    /** What this phone could be fixed for: the first reminder its settings stop. */
    val stoppedByPhone: Reminder? get() = list?.reminders?.firstOrNull { it.notWorking?.reason in phoneProblems }

    /** Nobody it could be about: view only, and the map shows no one. */
    val nobody: Boolean get() = !family.canEdit && family.onMap != null && family.others.isEmpty()
}

/** Set, and its place there: only the member's location is missing, or nothing. */
internal val Reminder.needsOwnLocation: Boolean
    get() = group != ReminderGroup.Came && notWorking.let { it == null || !it.isAboutPlace }

private val ReminderNotWorking.isAboutPlace: Boolean
    get() = reason == ReminderProblem.PlaceDeleted || reason == ReminderProblem.NoPlaceOfTheKind

private val phoneProblems = setOf(ReminderProblem.PhoneLocationOff, ReminderProblem.PhonePermissionMissing)

/** What the reminders' screen says once, or does once. */
sealed interface RemindersNotice {
    data class Deleted(
        val reminder: Reminder,
    ) : RemindersNotice

    data class Cleared(
        val reminderIds: List<String>,
    ) : RemindersNotice

    data object SetAgain : RemindersNotice

    /** The switch is on: the phone may need the set-up's steps before it sends. */
    data object OwnLocationOn : RemindersNotice

    /** The switch is off, with how many reminders stop working. */
    data class OwnLocationOff(
        val stopping: Int,
    ) : RemindersNotice

    data class Failed(
        val cause: Exception,
    ) : RemindersNotice
}
