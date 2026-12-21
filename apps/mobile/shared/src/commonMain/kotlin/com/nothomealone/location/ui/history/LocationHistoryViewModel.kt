package com.nothomealone.location.ui.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.time.todayIn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.plus
import kotlin.time.Clock

/**
 * One member's history (design 1.4): their path on a day picked within what the family keeps, today first, on
 * the phone's clock in [timeZone]. Only times they shared with the member are there. On the member's own history,
 * "Delete my history" asks first, then deletes every position kept for them (redesign B.3 moves it here from Your
 * location); [notices] says it is done, or why not.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class LocationHistoryViewModel(
    val memberId: String,
    private val repository: LocationRepository,
    membersRepository: MembersRepository,
    session: StateFlow<SessionState>,
    clock: Clock,
    private val timeZone: TimeZone,
) : ViewModel() {
    /** The day picked; null follows today, as it moves on at midnight. */
    private val dayPicked = MutableStateFlow<LocalDate?>(null)
    private val deleting = MutableStateFlow(DeleteStep.None)
    private val noticeChannel = Channel<HistoryNotice>(Channel.BUFFERED)

    /** What the history tells the member once. */
    val notices: Flow<HistoryNotice> = noticeChannel.receiveAsFlow()

    private val days: Flow<ShownDay> =
        combine(todayIn(timeZone, clock), dayPicked) { today, picked -> ShownDay(today = today, day = picked ?: today) }

    val uiState: StateFlow<LocationHistoryUiState> =
        days
            .flatMapLatest { shown ->
                combine(
                    repository.history(memberId, shown.day, timeZone),
                    membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
                    repository.historyDays.map { (it as? LoadState.Content)?.data },
                    session,
                    deleting,
                ) { positions, members, historyDays, signedIn, delete ->
                    LocationHistoryUiState(
                        today = shown.today,
                        day = shown.day,
                        member = members.find { it.id == memberId },
                        positions = positions,
                        historyDays = historyDays,
                        canSetUpMap = (signedIn as? SessionState.SignedIn)?.member?.let(::actsAsAdmin) == true,
                        isYou = (signedIn as? SessionState.SignedIn)?.member?.id == memberId,
                        askingToDelete = delete == DeleteStep.Asking,
                        deleting = delete == DeleteStep.Deleting,
                    )
                }
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationHistoryUiState())

    /** The family's map in [look], the app's colours and language. */
    fun map(look: MapLook): Flow<LoadState<FamilyMapSpec>> = repository.mapSpec(look)

    /** Day before: never before the oldest day the family keeps ([LocationHistoryUiState.canGoBack]). */
    fun showDayBefore() = step { it.minus(1, DateTimeUnit.DAY) }

    /** Day after: never past today ([LocationHistoryUiState.canGoOn]). */
    fun showDayAfter() = step { it.plus(1, DateTimeUnit.DAY) }

    /** "Try again" and pull to refresh: the day shown. */
    suspend fun refresh() {
        uiState.value.day?.let { repository.refreshHistory(memberId, it, timeZone) }
    }

    /** "Try again" on the map. */
    suspend fun refreshMap(look: MapLook) = repository.refreshMapSpec(look)

    /** "Delete my history", on the member's own history: asks first (design 3.5). */
    fun onDeleteHistory() = deleting.update { if (it == DeleteStep.None) DeleteStep.Asking else it }

    fun onDeleteHistoryDismissed() = deleting.update { if (it == DeleteStep.Asking) DeleteStep.None else it }

    /** "Delete history" in the confirm: every position kept for the member goes, their newest too. */
    fun onDeleteHistoryConfirmed() {
        if (deleting.value != DeleteStep.Asking) return
        deleting.value = DeleteStep.Deleting
        viewModelScope.launch {
            try {
                repository.deleteHistory(memberId)
                noticeChannel.send(HistoryNotice.Deleted)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(HistoryNotice.DeleteFailed(exception))
            } finally {
                deleting.value = DeleteStep.None
            }
        }
    }

    // From the day picked rather than the one shown, which waits for the day's load: a quick second tap counts too.
    private fun step(move: (LocalDate) -> LocalDate) {
        val state = uiState.value
        val today = state.today ?: return
        val day = move(dayPicked.value ?: today)
        val kept = state.historyDays
        if (kept != null && day < today.minus(kept, DateTimeUnit.DAY)) return
        // Today is the history without a day picked, so it moves on at midnight.
        dayPicked.value = day.takeIf { it < today }
    }

    private enum class DeleteStep { None, Asking, Deleting }

    private data class ShownDay(
        val today: LocalDate,
        val day: LocalDate,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class LocationHistoryUiState(
    /** Null until the day is known, as the screen first opens. */
    val today: LocalDate? = null,
    val day: LocalDate? = null,
    /** Null until the family list loads, or for a member no longer in it. */
    val member: Member? = null,
    /** The day's positions, oldest first. */
    val positions: LoadState<List<PathPoint>> = LoadState.Loading,
    /** How many days the family keeps; null until it loads. */
    val historyDays: Int? = null,
    /** Whether the member may set up the family's map, which changes what its absence says. */
    val canSetUpMap: Boolean = false,
    /** The member's own history, which they may delete. */
    val isYou: Boolean = false,
    /** "Delete your location history?" is asked (design 3.5). */
    val askingToDelete: Boolean = false,
    /** The delete is on its way. */
    val deleting: Boolean = false,
) {
    /** Whether the day before is still kept: never before the oldest day the family keeps, once that is known. */
    val canGoBack: Boolean
        get() {
            val shown = day ?: return false
            val kept = historyDays ?: return true
            val oldest = today?.minus(kept, DateTimeUnit.DAY) ?: return false
            return shown.minus(1, DateTimeUnit.DAY) >= oldest
        }

    /** Whether there is a day after the one shown: never past today. */
    val canGoOn: Boolean
        get() {
            val shown = day ?: return false
            val current = today ?: return false
            return shown < current
        }
}

/** What the history tells the member once. */
sealed interface HistoryNotice {
    /** "Your location history is deleted." */
    data object Deleted : HistoryNotice

    /** The server refused the delete, or couldn't be reached. */
    data class DeleteFailed(
        val cause: Exception,
    ) : HistoryNotice
}
