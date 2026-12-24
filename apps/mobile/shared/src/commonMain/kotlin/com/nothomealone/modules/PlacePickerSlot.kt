package com.nothomealone.modules

import androidx.compose.runtime.Composable
import com.nothomealone.links.StoredLink
import org.jetbrains.compose.resources.DrawableResource

/**
 * A picker of places a module offers other modules' forms, such as Location's family places for a Calendar event's
 * place (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md). The shell routes it to
 * the forms ([com.nothomealone.shell.placepicker.rememberPlacePicker]), so the form's module never names the one
 * offering it.
 */
interface PlacePickerSlot {
    /** The member's permission on the offering module the picker needs; below it, no form is offered it. */
    val needs: ModulePermission

    /**
     * What typing [query] in the dock's place panel finds ([com.nothomealone.shell.placepicker.placePanel]): the
     * module's own places by name, all of them for an empty one, then others it can only name. The panel calls it on
     * every composition, so it may keep its search here.
     */
    @Composable
    fun found(query: String): FoundPlaces
}

/** The [places] a [PlacePickerSlot] found, and what the member should know about them. */
class FoundPlaces(
    val places: List<FoundPlace>,
    /** Under the places: that they load or couldn't, or where the words typed are sent; null for nothing. */
    val note: String? = null,
    /** "Try again" after they couldn't load. */
    val onRetry: (suspend () -> Unit)? = null,
)

/** One place found: picked, it is kept as its [link], or as [text] when it is only a name, as an address is. */
data class FoundPlace(
    val name: String,
    /** The second line, such as the street it is on. */
    val supporting: String?,
    val icon: DrawableResource,
    val link: StoredLink?,
    val text: String = name,
)
