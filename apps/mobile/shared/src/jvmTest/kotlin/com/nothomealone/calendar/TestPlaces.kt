package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.FoundPlace
import com.nothomealone.modules.FoundPlaces
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_school
import com.nothomealone.resources.ic_waves

/** The places another module offers: the family's Aquapark and School, and Aqua Fitness, only a name on the map. */
internal object TestPlaces : PlacePickerSlot {
    val aquapark = StoredLink("location", "p-aquapark")

    override val needs: ModulePermission = ModulePermission.View

    private val all =
        listOf(
            FoundPlace("Aquapark", "One of your family's places", Res.drawable.ic_waves, aquapark),
            FoundPlace("School", "One of your family's places", Res.drawable.ic_school, StoredLink("location", "p-school")),
            FoundPlace("Aqua Fitness", "ul. Merliniego 4", Res.drawable.ic_map_pin, link = null, text = "Aqua Fitness, ul. Merliniego 4"),
        )

    @Composable
    override fun found(query: String) = FoundPlaces(all.filter { it.name.contains(query, ignoreCase = true) })
}
