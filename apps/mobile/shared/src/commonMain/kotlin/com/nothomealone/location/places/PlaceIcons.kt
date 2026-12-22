package com.nothomealone.location.places

import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_briefcase
import com.nothomealone.resources.ic_dumbbell
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_house_heart
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_route
import com.nothomealone.resources.ic_school
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_waves
import com.nothomealone.resources.location_places_icons_family_home
import com.nothomealone.resources.location_places_icons_home
import com.nothomealone.resources.location_places_icons_pin
import com.nothomealone.resources.location_places_icons_school
import com.nothomealone.resources.location_places_icons_shopping
import com.nothomealone.resources.location_places_icons_sport
import com.nothomealone.resources.location_places_icons_swimming
import com.nothomealone.resources.location_places_icons_work
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** The Lucide icon a place is drawn with (docs/location/design/redesign.html B.6). */
val PlaceIcon.drawable: DrawableResource
    get() =
        when (this) {
            PlaceIcon.Pin -> Res.drawable.ic_map_pin
            PlaceIcon.Home -> Res.drawable.ic_house
            PlaceIcon.FamilyHome -> Res.drawable.ic_house_heart
            PlaceIcon.School -> Res.drawable.ic_school
            PlaceIcon.Work -> Res.drawable.ic_briefcase
            PlaceIcon.Sport -> Res.drawable.ic_dumbbell
            PlaceIcon.Swimming -> Res.drawable.ic_waves
            PlaceIcon.Shopping -> Res.drawable.ic_shopping_cart
        }

/** What the form's chips call the icon: "Family home". */
val PlaceIcon.label: StringResource
    get() =
        when (this) {
            PlaceIcon.Pin -> Res.string.location_places_icons_pin
            PlaceIcon.Home -> Res.string.location_places_icons_home
            PlaceIcon.FamilyHome -> Res.string.location_places_icons_family_home
            PlaceIcon.School -> Res.string.location_places_icons_school
            PlaceIcon.Work -> Res.string.location_places_icons_work
            PlaceIcon.Sport -> Res.string.location_places_icons_sport
            PlaceIcon.Swimming -> Res.string.location_places_icons_swimming
            PlaceIcon.Shopping -> Res.string.location_places_icons_shopping
        }

/** The icon a search result of [kind] is drawn with. */
val AddressKind.drawable: DrawableResource
    get() =
        when (this) {
            AddressKind.Address, AddressKind.Place -> Res.drawable.ic_map_pin
            AddressKind.Street -> Res.drawable.ic_route
            AddressKind.Area -> Res.drawable.ic_map
            AddressKind.School, AddressKind.NurserySchool -> Res.drawable.ic_school
            AddressKind.Sport -> Res.drawable.ic_dumbbell
            AddressKind.SwimmingPool -> Res.drawable.ic_waves
            AddressKind.Shop -> Res.drawable.ic_shopping_cart
        }

/** The icon a new place from a result of [kind] starts with: its own kind's where one fits, else the pin. */
fun placeIconFor(kind: AddressKind?): PlaceIcon =
    when (kind) {
        AddressKind.School, AddressKind.NurserySchool -> PlaceIcon.School
        AddressKind.SwimmingPool -> PlaceIcon.Swimming
        AddressKind.Sport -> PlaceIcon.Sport
        AddressKind.Shop -> PlaceIcon.Shopping
        else -> PlaceIcon.Pin
    }
