package com.nothomealone.shoppinglist

import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.FieldChange
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.ui.ItemDraft
import com.nothomealone.shoppinglist.ui.changesOf
import com.nothomealone.shoppinglist.ui.findItems
import com.nothomealone.shoppinglist.ui.formatQuantity
import com.nothomealone.shoppinglist.ui.groupItems
import com.nothomealone.shoppinglist.ui.newItemOf
import com.nothomealone.shoppinglist.ui.parseQuantity
import com.nothomealone.shoppinglist.ui.steppedQuantity
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** One list's pure parts: grouping, finding an item, and an item's fields. */
class ListItemsTest {
    @Test
    fun itemsToBuyGroupByTheFamilysOrderAndTheBoughtComeApart() {
        // The family put Pantry first and Dairy second; the categories it lacks follow in their fixed order.
        val groups = groupItems(ShoppingStates.items, listOf(Category.Pantry, Category.Dairy))

        assertEquals(listOf(Category.Pantry, Category.Dairy, Category.Produce, Category.Bakery), groups.toBuy.map { it.category })
        assertEquals(listOf("Milk", "Eggs", "Butter"), groups.toBuy[1].items.map { it.item.name })
        assertEquals(listOf("i8", "i9", "i10"), groups.bought.map { it.item.id })
    }

    @Test
    fun hiddenItemsAreLeftOutAndEmptyGroupsWithThem() {
        val groups = groupItems(ShoppingStates.items, Category.entries, hidden = setOf("i7", "i8", "i9", "i10"))

        assertEquals(listOf(Category.Produce, Category.Dairy, Category.Bakery), groups.toBuy.map { it.category })
        assertTrue(groups.bought.isEmpty())
    }

    @Test
    fun anItemTickedInThisVisitKeepsItsPlace() {
        val milk = ShoppingStates.items.single { it.item.name == "Milk" }
        val ticked = milk.copy(item = milk.item.copy(boughtBy = "m1", boughtAt = milk.item.addedAt))
        // The server puts what is bought last.
        val items = ShoppingStates.items - milk + ticked

        val groups = groupItems(items, Category.entries, staying = setOf(milk.item.id))

        val dairy = groups.toBuy.single { it.category == Category.Dairy }
        assertEquals(listOf("Milk", "Eggs", "Butter"), dairy.items.map { it.item.name })
        assertEquals(2, dairy.left)
        assertEquals(listOf("i8", "i9", "i10"), groups.bought.map { it.item.id })
    }

    @Test
    fun typingFindsWhatIsOnTheListThenWhatCanBeAddedAgain() {
        val items = ShoppingStates.items + ShoppingStates.item("i11", "Coffee filters", Category.Household, bought = true)

        val coffee = findItems(items, ShoppingStates.suggestions, " COFFEE ")
        assertEquals(listOf("Coffee", "Coffee filters"), coffee.items.map { it.item.name })
        // Coffee waits to be bought, so it isn't offered again.
        assertTrue(coffee.offers.isEmpty())

        val milkBought = listOf(ShoppingStates.item("i3", "Milk", Category.Dairy, bought = true))
        assertEquals(listOf("Milk"), findItems(milkBought, ShoppingStates.suggestions, "mil").offers.map { it.name })
    }

    @Test
    fun aQuantityStepsByOneAndNeverToNothing() {
        assertEquals("3", steppedQuantity("2", 1.0, "en"))
        assertEquals("1,5", steppedQuantity("0,5", 1.0, "pl"))
        assertNull(steppedQuantity("1", -1.0, "en"))
        assertNull(steppedQuantity("9999", 1.0, "en"))
        assertNull(steppedQuantity("a few", 1.0, "en"))
    }

    @Test
    fun theFormSendsOnlyWhatChanged() {
        val milk = ShoppingStates.items[2].item
        val opened = ItemDraft.of(milk, "en")
        assertEquals(ItemChanges(), changesOf(milk, opened.read()!!))

        val changed = opened.copy(quantity = "3", unit = null, note = "  ")
        assertEquals(
            ItemChanges(quantity = FieldChange.Set(3.0), unit = FieldChange.Set(null), note = FieldChange.Set(null)),
            changesOf(milk, changed.read()!!),
        )
        assertEquals(ItemChanges(name = FieldChange.Set("Oat milk")), changesOf(milk, opened.copy(name = " Oat milk ").read()!!))
    }

    @Test
    fun aDraftWithoutANameOrAQuantityIsNotRead() {
        val draft = ItemDraft.new("pl").copy(name = "Cheese")
        assertEquals("1", draft.quantity)
        assertNull(draft.copy(name = " ").read())
        assertNull(draft.copy(quantity = "0").read())
        assertNull(draft.copy(quantity = "1.2345").read())
        assertNull(draft.copy(quantity = "10000").read())
        assertEquals(NewItem("Cheese"), newItemOf(draft.read()!!))
        assertEquals(
            NewItem("Cheese", quantity = 0.5, unit = ItemUnit.Kilograms, category = Category.Dairy),
            newItemOf(draft.copy(quantity = "0,5", unit = ItemUnit.Kilograms, category = Category.Dairy).read()!!),
        )
    }

    @Test
    fun quantitiesAreWrittenAndReadInEitherLanguagesWay() {
        assertEquals("0,5", formatQuantity(0.5, "pl"))
        assertEquals("1.25", formatQuantity(1.25, "en"))
        assertEquals("2", formatQuantity(2.0, "en"))
        assertEquals(0.5, parseQuantity("0,5"))
        assertEquals(9999.0, parseQuantity("9999"))
        assertNull(parseQuantity("-1"))
    }

    @Test
    fun aSuggestionAddsWithItsCategoryUnitAndLastAmount() {
        assertEquals(
            NewItem("Milk", quantity = 2.0, unit = ItemUnit.Litres, category = Category.Dairy),
            newItemOf(ShoppingStates.suggestions[0]),
        )
    }
}
