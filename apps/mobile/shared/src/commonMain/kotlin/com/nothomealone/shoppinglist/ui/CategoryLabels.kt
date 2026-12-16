package com.nothomealone.shoppinglist.ui

import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_categories_bakery
import com.nothomealone.resources.shopping_list_categories_beverages
import com.nothomealone.resources.shopping_list_categories_dairy
import com.nothomealone.resources.shopping_list_categories_frozen
import com.nothomealone.resources.shopping_list_categories_household
import com.nothomealone.resources.shopping_list_categories_meat_seafood
import com.nothomealone.resources.shopping_list_categories_other
import com.nothomealone.resources.shopping_list_categories_pantry
import com.nothomealone.resources.shopping_list_categories_personal_care
import com.nothomealone.resources.shopping_list_categories_produce
import com.nothomealone.resources.shopping_list_categories_snacks
import com.nothomealone.shoppinglist.data.Category
import org.jetbrains.compose.resources.StringResource

/** A category's name, as the web's `categories.<key>` says it. */
internal fun categoryName(category: Category): StringResource =
    when (category) {
        Category.Produce -> Res.string.shopping_list_categories_produce
        Category.Dairy -> Res.string.shopping_list_categories_dairy
        Category.MeatSeafood -> Res.string.shopping_list_categories_meat_seafood
        Category.Bakery -> Res.string.shopping_list_categories_bakery
        Category.Frozen -> Res.string.shopping_list_categories_frozen
        Category.Pantry -> Res.string.shopping_list_categories_pantry
        Category.Beverages -> Res.string.shopping_list_categories_beverages
        Category.Snacks -> Res.string.shopping_list_categories_snacks
        Category.Household -> Res.string.shopping_list_categories_household
        Category.PersonalCare -> Res.string.shopping_list_categories_personal_care
        Category.Other -> Res.string.shopping_list_categories_other
    }
