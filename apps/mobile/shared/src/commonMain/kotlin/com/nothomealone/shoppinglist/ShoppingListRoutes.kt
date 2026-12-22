package com.nothomealone.shoppinglist

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.CategoryOrderScreen
import com.nothomealone.shoppinglist.ui.ShoppingHistoryScreen
import com.nothomealone.shoppinglist.ui.ShoppingListScreen
import com.nothomealone.shoppinglist.ui.ShoppingListsScreen
import com.nothomealone.shoppinglist.ui.ShoppingModeScreen
import kotlinx.serialization.Serializable

/** Design 6.1, the Shopping tab's root. */
@Serializable
data object ShoppingListsRoute

/** Design 6.2: one list; an item's details and the add form are its sheets, not routes. */
@Serializable
data class ShoppingListRoute(
    val listId: String,
)

/** One list in shopping mode, opened from the lists or [overList], from the list's own screen. */
@Serializable
data class ShoppingModeRoute(
    val listId: String,
    val overList: Boolean = false,
)

/** Design 6.4: the family's favourites and history. */
@Serializable
data object ShoppingHistoryRoute

/** Design 6.5: the family's category order. */
@Serializable
data object CategoryOrderRoute

/** Adds the shopping list's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.shoppingListGraph(navigator: ShellNavigator) {
    composable<ShoppingListsRoute> { ShoppingListsScreen(navigator = navigator) }
    composable<ShoppingListRoute> { entry -> ShoppingListScreen(listId = entry.toRoute<ShoppingListRoute>().listId, navigator = navigator) }
    composable<ShoppingModeRoute> { entry ->
        val route = entry.toRoute<ShoppingModeRoute>()
        ShoppingModeScreen(listId = route.listId, overList = route.overList, navigator = navigator)
    }
    composable<ShoppingHistoryRoute> { ShoppingHistoryScreen(navigator = navigator) }
    composable<CategoryOrderRoute> { CategoryOrderScreen(navigator = navigator) }
}
