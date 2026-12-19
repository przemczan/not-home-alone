package com.nothomealone.shoppinglist

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.favouriteNamed
import com.nothomealone.shoppinglist.data.favourites
import com.nothomealone.shoppinglist.data.history
import com.nothomealone.shoppinglist.data.suggestionsFor
import kotlin.test.Test
import kotlin.test.assertEquals

class SuggestionsTest {
    private fun suggestion(
        name: String,
        favourite: Boolean = false,
        inHistory: Boolean = true,
    ) = Suggestion(
        name = name,
        historyId = if (inHistory) "h-$name" else null,
        favouriteId = if (favourite) "f-$name" else null,
        category = Category.Other,
        unit = null,
        lastQuantity = null,
        timesBought = 1,
        lastBoughtAt = null,
    )

    // In the server's ranking.
    private val all =
        listOf(
            suggestion("Milk"),
            suggestion("Oat milk", favourite = true),
            suggestion("Bread", favourite = true, inHistory = false),
            suggestion("Almond milk"),
        )

    @Test
    fun anEmptyFieldSuggestsTheFavourites() {
        assertEquals(listOf("Oat milk", "Bread"), suggestionsFor(all, "  ").map { it.name })
    }

    @Test
    fun typedTextSuggestsTheNamesHoldingItFavouritesFirst() {
        assertEquals(listOf("Oat milk", "Milk", "Almond milk"), suggestionsFor(all, " MILK").map { it.name })
    }

    @Test
    fun atMostFiveAreSuggested() {
        val many = (1..20).map { suggestion("Tea $it") }

        assertEquals(listOf("Tea 1", "Tea 2", "Tea 3", "Tea 4", "Tea 5"), suggestionsFor(many, "tea").map { it.name })
    }

    @Test
    fun atMostFiveFavouritesAreSuggestedOnAnEmptyField() {
        val favourites = (1..8).map { suggestion("Favourite $it", favourite = true) }

        assertEquals(5, suggestionsFor(favourites, "").size)
    }

    @Test
    fun theHistoryScreenSplitsFavouritesAndHistory() {
        assertEquals(listOf("Oat milk", "Bread"), favourites(all).map { it.name })
        assertEquals(listOf("Milk", "Oat milk", "Almond milk"), history(all).map { it.name })
        assertEquals("f-Bread", favouriteNamed(all, " bread ")?.favouriteId)
    }
}
