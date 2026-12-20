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
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.plus
import kotlin.time.Clock

/**
 * One member's history (design 1.4): their path on a day picked within what the family keeps, today first, on
 * the phone's clock in [timeZone]. Only times they shared with the member are there.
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
                ) { positions, members, historyDays, signedIn ->
                    LocationHistoryUiState(
                        today = shown.today,
                        day = shown.day,
                        member = members.find { it.id == memberId },
                        positions = positions,
                        historyDays = historyDays,
                        canSetUpMap = (signedIn as? SessionState.SignedIn)?.member?.let(::actsAsAdmin) == true,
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
