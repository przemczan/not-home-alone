package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.KeepScreenOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.shopping_list_list_screen_nothing_to_shop_text
import com.nothomealone.resources.shopping_list_list_screen_screen_stays_on
import com.nothomealone.resources.shopping_list_list_title
import com.nothomealone.resources.shopping_list_screens_everything_bought
import com.nothomealone.resources.shopping_list_shopping_mode_done
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ProgressRing
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.rememberSnackbarHostState
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Shopping mode: [ShoppingModeContent] wired to its own [viewModel] of the list. The screen stays on while it is
 * shown, and the items on the list once it loads are taken as seen. Deleting the list goes back past the list's own
 * screen too when shopping mode is open [overList].
 */
@Composable
internal fun ShoppingModeScreen(
    listId: String,
    overList: Boolean,
    navigator: ShellNavigator,
    viewModel: ShoppingListViewModel = koinViewModel { parametersOf(listId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    KeepScreenOn()
    OneListEffects(
        viewModel = viewModel,
        snackbar = snackbar,
        onDeleted = {
            navigator.back()
            if (overList) navigator.back()
        },
    )
    LaunchedEffect(viewModel) { viewModel.startShoppingMode() }
    ShoppingModeContent(
        uiState = uiState,
        snackbar = snackbar,
        onSeen = viewModel::onSeen,
        itemActions = itemActionsOf(uiState, navigator, snackbar),
        actions = shoppingListActions(viewModel, navigator, onShop = null),
    )
}

/**
 * Shopping mode as drawn from [uiState], for a phone held in one hand: only what was to buy when it opened or since,
 * in large rows that never fold, a ticked one staying in its place, and how much is left in the header. An item
 * another member added meanwhile shows "New" until opened, which calls [onSeen], or ticked.
 */
@Composable
internal fun ShoppingModeContent(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    snackbar: SnackbarHostState,
    onSeen: (String) -> Unit = {},
    itemActions: ItemActions? = null,
) {
    val panels = rememberOneListPanels()
    val list =
        uiState.data
            ?.shown
            ?.list
    val shown = uiState.data?.let(uiState::groups)
    ScreenLayout(
        title = list?.name ?: stringResource(Res.string.shopping_list_list_title),
        status = listStatus(uiState, StatusDot.Live) { stringResource(Res.string.shopping_list_list_screen_screen_stays_on) },
        onBack = actions.onBack,
        trailing = shown?.takeUnless { it.isEmpty }?.let { { ProgressRing(left = it.left, done = it.done) } },
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = openPanel(panels, uiState, actions, itemActions)) {
                if (uiState.list is LoadState.Error) {
                    TryAgainRow(actions.onRefresh)
                } else {
                    DockButtonRow(
                        text = stringResource(Res.string.shopping_list_shopping_mode_done),
                        icon = Res.drawable.ic_check,
                        onClick = actions.onBack,
                        onOptions = { panels.list = ListPanel.Options }.takeIf { list != null },
                    )
                }
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            OneListBody(uiState, padding) { groups ->
                if (groups.toBuy.isEmpty() && uiState.outbox.dropped.isEmpty()) {
                    ScreenMessage(
                        icon = Res.drawable.ic_shopping_basket,
                        title = stringResource(Res.string.shopping_list_screens_everything_bought),
                        text = stringResource(Res.string.shopping_list_list_screen_nothing_to_shop_text),
                        padding = padding,
                    )
                } else {
                    SectionedList(
                        sections = categorySections(groups),
                        keyOf = { it.item.id },
                        padding = padding,
                        before = droppedRow(uiState, panels),
                        foldsLong = false,
                    ) { row ->
                        val rowActions = itemRowActions(row, uiState, panels, actions)
                        ItemRow(
                            shown = row,
                            mayTick = uiState.mayChangeItems,
                            actions =
                                ItemRowActions(
                                    onSetBought = rowActions.onSetBought,
                                    onOpen = {
                                        onSeen(row.item.id)
                                        rowActions.onOpen()
                                    },
                                    onOptions = rowActions.onOptions,
                                ),
                            large = true,
                            isNew = uiState.isNew(row.item),
                        )
                    }
                }
            }
        }
    }
    itemActions?.OpenSheet()
}
