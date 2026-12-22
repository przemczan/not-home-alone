package com.nothomealone.shoppinglist

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import com.nothomealone.shoppinglist.ui.ArchivedListsScreen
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

/** Design 6.6: one list in shopping mode. */
@Serializable
data class ShoppingModeRoute(
    val listId: String,
)

/** Design 6.4: the family's favourites and history. */
@Serializable
data object ShoppingHistoryRoute

/** Design 6.5: the family's category order. */
@Serializable
data object CategoryOrderRoute

/** The archived lists, apart from the current ones. */
@Serializable
data object ArchivedListsRoute

/** Adds the shopping list's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.shoppingListGraph(navigator: ShellNavigator) {
    composable<ShoppingListsRoute> { UnmovedMainScreen { ShoppingListsScreen(navigator = navigator) } }
    composable<ShoppingListRoute> { entry -> ShoppingListScreen(listId = entry.toRoute<ShoppingListRoute>().listId, navigator = navigator) }
    composable<ShoppingModeRoute> { entry -> ShoppingModeScreen(listId = entry.toRoute<ShoppingModeRoute>().listId, navigator = navigator) }
    composable<ShoppingHistoryRoute> { ShoppingHistoryScreen(navigator = navigator) }
    composable<CategoryOrderRoute> { CategoryOrderScreen(navigator = navigator) }
    composable<ArchivedListsRoute> { ArchivedListsScreen(navigator = navigator) }
}
