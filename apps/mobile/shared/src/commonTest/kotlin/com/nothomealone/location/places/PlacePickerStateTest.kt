package com.nothomealone.location.places

import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.LocationStates
import com.nothomealone.modules.ModuleKeys
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** What Location's place picker shows another module's form, as the web's LocationPlacePicker. */
class PlacePickerStateTest {
    private val loaded = LoadState.Content(LocationStates.places, LocationStates.LOADED_AT)

    private fun link(placeId: String) = StoredLink(ModuleKeys.LOCATION, placeId)

    @Test
    fun saysSoWhileThePlacesLoadOrFail() {
        assertEquals(PlacePickerState.Loading, placePickerState(LoadState.Loading, null))
        assertEquals(PlacePickerState.LoadFailed, placePickerState(LoadState.Error(IllegalStateException("offline")), null))
    }

    @Test
    fun offersNothingToPickWithoutPlaces() {
        assertEquals(PlacePickerState.Empty, placePickerState(LoadState.Content(emptyList(), LocationStates.LOADED_AT), null))
    }

    @Test
    fun offersThePlacesWithThePickedOne() {
        assertEquals(
            PlacePickerState.Choosing(LocationStates.places, LocationStates.HOME_ID, unlisted = false),
            placePickerState(loaded, link(LocationStates.HOME_ID)),
        )
        assertEquals(PlacePickerState.Choosing(LocationStates.places, null, unlisted = false), placePickerState(loaded, null))
    }

    @Test
    fun keepsAPlaceNoLongerListedPicked() {
        assertEquals(PlacePickerState.Choosing(LocationStates.places, "p-gone", unlisted = true), placePickerState(loaded, link("p-gone")))
        assertEquals(
            PlacePickerState.Choosing(emptyList(), "p-gone", unlisted = true),
            placePickerState(LoadState.Content(emptyList(), LocationStates.LOADED_AT), link("p-gone")),
        )
    }

    @Test
    fun picksAPlaceAsALinkToIt() {
        assertEquals(StoredLink("location", "p-home"), placeLinkOf("p-home"))
        assertNull(placeLinkOf(null))
    }
}
