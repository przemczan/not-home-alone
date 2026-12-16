package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_amounts_bag
import com.nothomealone.resources.shopping_list_amounts_bottle
import com.nothomealone.resources.shopping_list_amounts_can
import com.nothomealone.resources.shopping_list_amounts_dag
import com.nothomealone.resources.shopping_list_amounts_g
import com.nothomealone.resources.shopping_list_amounts_jar
import com.nothomealone.resources.shopping_list_amounts_kg
import com.nothomealone.resources.shopping_list_amounts_l
import com.nothomealone.resources.shopping_list_amounts_ml
import com.nothomealone.resources.shopping_list_amounts_pack
import com.nothomealone.resources.shopping_list_amounts_pieces
import com.nothomealone.resources.shopping_list_units_bag
import com.nothomealone.resources.shopping_list_units_bottle
import com.nothomealone.resources.shopping_list_units_can
import com.nothomealone.resources.shopping_list_units_dag
import com.nothomealone.resources.shopping_list_units_g
import com.nothomealone.resources.shopping_list_units_jar
import com.nothomealone.resources.shopping_list_units_kg
import com.nothomealone.resources.shopping_list_units_l
import com.nothomealone.resources.shopping_list_units_ml
import com.nothomealone.resources.shopping_list_units_pack
import com.nothomealone.resources.shopping_list_units_pieces
import com.nothomealone.shoppinglist.data.DEFAULT_QUANTITY
import com.nothomealone.shoppinglist.data.ItemUnit
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The language quantities are written in now, for [formatQuantity]. */
@Composable
internal fun quantityLanguage(): String = Locale.current.language

/**
 * How much to buy, as the web's `amountOf`: "2 bottles" or "0,5 kg"; empty for a plain 1 with no unit,
 * which goes without saying.
 */
@Composable
internal fun amountText(
    quantity: Double,
    unit: ItemUnit?,
): String {
    val amount = formatQuantity(quantity, quantityLanguage())
    if (unit == null) return if (quantity == DEFAULT_QUANTITY) "" else amount
    return when (val text = amountOf(unit)) {
        is UnitAmount.Counted -> pluralStringResource(text.resource, pluralCount(quantity), amount)
        is UnitAmount.Measured -> stringResource(text.resource, amount)
    }
}

/**
 * The plural form a quantity takes: a whole one's own; a fraction takes the form of 2, which is English's
 * "other" and, in Polish, the form fractions share ("1,5 opakowania").
 */
private fun pluralCount(quantity: Double): Int = if (quantity % 1.0 == 0.0) quantity.toInt() else FRACTION_PLURAL_COUNT

private const val FRACTION_PLURAL_COUNT = 2

private sealed interface UnitAmount {
    data class Counted(
        val resource: PluralStringResource,
    ) : UnitAmount

    data class Measured(
        val resource: StringResource,
    ) : UnitAmount
}

private fun amountOf(unit: ItemUnit): UnitAmount =
    when (unit) {
        ItemUnit.Pieces -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_pieces)
        ItemUnit.Pack -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_pack)
        ItemUnit.Bag -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_bag)
        ItemUnit.Can -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_can)
        ItemUnit.Bottle -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_bottle)
        ItemUnit.Jar -> UnitAmount.Counted(Res.plurals.shopping_list_amounts_jar)
        ItemUnit.Grams -> UnitAmount.Measured(Res.string.shopping_list_amounts_g)
        ItemUnit.Decagrams -> UnitAmount.Measured(Res.string.shopping_list_amounts_dag)
        ItemUnit.Kilograms -> UnitAmount.Measured(Res.string.shopping_list_amounts_kg)
        ItemUnit.Millilitres -> UnitAmount.Measured(Res.string.shopping_list_amounts_ml)
        ItemUnit.Litres -> UnitAmount.Measured(Res.string.shopping_list_amounts_l)
    }

/** A unit's name for the unit picker, as the web's `units.<key>`. */
internal fun unitName(unit: ItemUnit): StringResource =
    when (unit) {
        ItemUnit.Pieces -> Res.string.shopping_list_units_pieces
        ItemUnit.Pack -> Res.string.shopping_list_units_pack
        ItemUnit.Bag -> Res.string.shopping_list_units_bag
        ItemUnit.Can -> Res.string.shopping_list_units_can
        ItemUnit.Bottle -> Res.string.shopping_list_units_bottle
        ItemUnit.Jar -> Res.string.shopping_list_units_jar
        ItemUnit.Grams -> Res.string.shopping_list_units_g
        ItemUnit.Decagrams -> Res.string.shopping_list_units_dag
        ItemUnit.Kilograms -> Res.string.shopping_list_units_kg
        ItemUnit.Millilitres -> Res.string.shopping_list_units_ml
        ItemUnit.Litres -> Res.string.shopping_list_units_l
    }
