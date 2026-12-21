package com.nothomealone.location.places

import androidx.compose.foundation.text.input.TextFieldState
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationNewPlaceRoute
import com.nothomealone.location.data.AddressResult
import com.nothomealone.location.data.AddressSearchOutcome
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.isNamedPlace
import com.nothomealone.location.map.LatLng
import com.nothomealone.members.Member
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * "Add a place" (docs/location/design/redesign.html B.5): the search adding a place starts with. From the third letter,
 * once the words rest for [DEBOUNCE_MILLIS], the server searches addresses and named places, a newer search cancelling
 * the one on its way; the family's own places whose names match come first, then the server's results nearest the
 * member's last known position (worked out here: the position never goes with the search), at most
 * [MAX_RESULTS], with the letters that match marked. Under the field, "Use where I am now" says where that is.
 */
class AddPlaceViewModel(
    initialQuery: String,
    private val repository: LocationRepository,
) : ViewModel() {
    /** The words as typed: the screen tells [onQueryChange] each change. */
    val query = TextFieldState(initialQuery)

    private val search = MutableStateFlow(Search())
    private var searching: Job? = null

    val uiState: StateFlow<AddPlaceUiState> =
        combine(repository.places, repository.membersOnMap, search) { places, onMap, current ->
            val located = (onMap as? LoadState.Content)?.data.orEmpty()
            val you = located.firstOrNull { it.isYou }?.latest
            val words = current.words.takeIf { it.length >= PlaceLimits.SEARCH_MIN_LENGTH }
            AddPlaceUiState(
                words = current.words,
                yourPosition = you?.position,
                yourPlaceName = you?.placeName,
                family = words?.let { familyMatches((places as? LoadState.Content)?.data.orEmpty(), located, it) }.orEmpty(),
                results = if (words == null) AddressResults.NotYet else current.results(words, you?.position),
                source = current.found?.source,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), AddPlaceUiState())

    /**
     * The field holds [text]: from the third letter a search in [language] starts once the words rest, any search on its
     * way giving way to it; with fewer, the results go.
     */
    fun onQueryChange(
        text: String,
        language: String,
    ) {
        val words = text.trim()
        val current = search.value
        if (words == current.words && language == current.language) return
        searching?.cancel()
        if (words.length < PlaceLimits.SEARCH_MIN_LENGTH) {
            search.update { it.copy(words = words, language = language, waiting = false, failed = false) }
            return
        }
        search.update { it.copy(words = words, language = language, waiting = true, failed = false) }
        searching =
            viewModelScope.launch {
                delay(DEBOUNCE_MILLIS)
                answer(words, language)
            }
    }

    /** "Try again" after a failed search: the same words, at once. */
    fun retry() {
        val current = search.value
        if (current.words.length < PlaceLimits.SEARCH_MIN_LENGTH) return
        searching?.cancel()
        search.update { it.copy(waiting = true, failed = false) }
        searching = viewModelScope.launch { answer(current.words, current.language) }
    }

    // An answer for words no longer in the field is dropped, should it land after the newer search started.
    private suspend fun answer(
        words: String,
        language: String,
    ) {
        val outcome = repository.searchAddresses(words, language)
        search.update { current ->
            when {
                current.words != words || current.language != language -> current
                outcome is AddressSearchOutcome.Found -> current.copy(found = outcome, foundFor = words, waiting = false)
                else -> current.copy(waiting = false, failed = true)
            }
        }
    }

    /** The words searched and what the newest answer said. */
    private data class Search(
        val words: String = "",
        val language: String = "",
        /** The newest answer, kept while the next is on its way so the list doesn't flicker. */
        val found: AddressSearchOutcome.Found? = null,
        val foundFor: String = "",
        val waiting: Boolean = false,
        val failed: Boolean = false,
    ) {
        fun results(
            words: String,
            from: LatLng?,
        ): AddressResults {
            val shown = found
            return when {
                failed -> AddressResults.Failed
                shown == null -> AddressResults.Waiting
                shown.source == null -> AddressResults.NowhereToSearch
                else -> AddressResults.Shown(shown.source, nearestFirst(shown.results, from, if (waiting) foundFor else words))
            }
        }
    }

    companion object {
        /** How long the words rest before they're searched. */
        const val DEBOUNCE_MILLIS = 300L

        /** The most results "On the map" shows. */
        const val MAX_RESULTS = 8

        private const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The family's places whose names hold [words], accents and case aside, in the family's order, each with who is there. */
internal fun familyMatches(
    places: List<Place>,
    located: List<MemberOnMap>,
    words: String,
): List<FamilyPlaceResult> =
    places
        .filter { matchesSearch(it.name, words) }
        .map { FamilyPlaceResult(it, hereNow(it.id, located), matchedRanges(it.name, words)) }

/** [results] nearest [from] first, the server's order without a position, at most [AddPlaceViewModel.MAX_RESULTS]. */
internal fun nearestFirst(
    results: List<AddressResult>,
    from: LatLng?,
    words: String,
): List<FoundAddress> {
    val measured = results.map { FoundAddress(it, from?.let { here -> distanceMetres(here, it.position) }, matchedRanges(it.name, words)) }
    val ordered = if (from == null) measured else measured.sortedBy { it.distanceMetres }
    return ordered.take(AddPlaceViewModel.MAX_RESULTS)
}

/** B.6 for [result], found searching [query]: a named place starts with its name; an address, street or area without. */
fun newPlaceRouteFor(
    result: AddressResult,
    query: String,
): LocationNewPlaceRoute =
    LocationNewPlaceRoute(
        latitude = result.position.latitude,
        longitude = result.position.longitude,
        name = if (result.kind.isNamedPlace) result.name else "",
        address = result.name,
        area = result.area.orEmpty(),
        kind = result.kind.key,
        query = query,
    )

data class AddPlaceUiState(
    /** The words in the field, trimmed. */
    val words: String = "",
    /** Where the member was last seen, for "Use where I am now" and the distances; null when unknown. */
    val yourPosition: LatLng? = null,
    /** What the map calls that spot: "near Marszałkowska, Śródmieście". */
    val yourPlaceName: PlaceName? = null,
    /** "Your family's places": those whose names match, from the third letter. */
    val family: List<FamilyPlaceResult> = emptyList(),
    val results: AddressResults = AddressResults.NotYet,
    /** Where the newest search ran, for the line under the results; null before one answered. */
    val source: AddressSearchSource? = null,
) {
    /**
     * Whether "Use where I am now" and "Pick on the map" show: until the third letter, when there's nowhere to search,
     * and when the search failed, so a place can still be added by its pin.
     */
    val showsWaysIn: Boolean
        get() = results == AddressResults.NotYet || results == AddressResults.NowhereToSearch || results == AddressResults.Failed

    /** Whether "Use where I am now" is offered: only with a position the member shared, never at someone else's or 0,0. */
    val canUseWhereIAm: Boolean get() = yourPosition != null

    /** Nothing matched: not the family's places, nor anything on the map. */
    val nothingFound: Boolean get() = family.isEmpty() && (results as? AddressResults.Shown)?.results?.isEmpty() == true
}

/** What the search on the map shows. */
sealed interface AddressResults {
    /** Fewer than three letters: only the ways in. */
    data object NotYet : AddressResults

    /** The first search is on its way. */
    data object Waiting : AddressResults

    /** There's nowhere to search, such as OpenFreeMap without a map file: only the ways in show. */
    data object NowhereToSearch : AddressResults

    /** The search couldn't run: an inline error with Try again. */
    data object Failed : AddressResults

    /** What the search on [source] found, nearest first. */
    data class Shown(
        val source: AddressSearchSource,
        val results: List<FoundAddress>,
    ) : AddressResults
}

/** One of the family's places the words match, with who is there now and the letters that match. */
data class FamilyPlaceResult(
    val place: Place,
    val hereNow: List<Member>,
    val matches: List<IntRange>,
)

/** A result on the map, with how far it is from the member, when known, and the letters that match. */
data class FoundAddress(
    val result: AddressResult,
    val distanceMetres: Double?,
    val matches: List<IntRange>,
)
