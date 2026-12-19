package com.nothomealone.shoppinglist.ui

import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.platform.KeepScreenOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_list_bought
import com.nothomealone.resources.shopping_list_list_load_failed
import com.nothomealone.resources.shopping_list_list_loading
import com.nothomealone.resources.shopping_list_list_title
import com.nothomealone.resources.shopping_list_lists_open_item_count
import com.nothomealone.resources.shopping_list_shopping_mode_done
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 6.6, shopping mode: [ShoppingModeContent] wired to its own [viewModel] of the list, its notices and
 * the outbox's "Back online" shown as snackbars. The screen stays on while it is shown, and the items on
 * the list once it loads are taken as seen.
 */
@Composable
internal fun ShoppingModeScreen(
    listId: String,
    navigator: ShellNavigator,
    viewModel: ShoppingListViewModel = koinViewModel { parametersOf(listId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    KeepScreenOn()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    SentNotices(sent = viewModel.sent, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.startShoppingMode() }
    ShoppingModeContent(
        uiState = uiState,
        snackbar = snackbar,
        onSeen = viewModel::onSeen,
        actions =
            ShoppingListActions(
                onRefresh = viewModel::refresh,
                onBack = navigator::back,
                onSetBought = viewModel::onSetBought,
                onEdit = viewModel::onEdit,
                onDeleteItem = viewModel::onDeleteItem,
                onSetFavourite = viewModel::onSetFavourite,
            ),
    )
}

/**
 * Shopping mode as drawn from [uiState] (design 6.6), for a phone held in one hand: the list's name and
 * the items to buy with "Done shopping", which calls [ShoppingListActions.onBack]; the offline or sending
 * bar (6.7, 6.8); then the items to buy in 64 dp rows under their categories, and the bought ones, with no
 * quick add. A ticked item shows a spinner in its checkbox's place while the tick is saved, then stays
 * struck through for a moment and slides into Bought; with reduced motion it moves at once. An item
 * another member added since the mode opened shows "New" until opened or ticked, each of which calls
 * [onSeen]; a row opens the item sheet.
 */
@Composable
internal fun ShoppingModeContent(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    onSeen: (String) -> Unit = {},
) {
    val itemSheet = rememberItemSheetState()
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            ShoppingModeTopBar(uiState = uiState, onDone = actions.onBack)
            OutboxBanner(offline = uiState.offline, outbox = uiState.outbox)
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.list,
                    errorTitle = stringResource(Res.string.shopping_list_list_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { ListsSkeleton(label = stringResource(Res.string.shopping_list_list_loading)) },
                    isEmpty = { it.shown.items.isEmpty() },
                    empty = { NoItems(mayChangeItems = false) },
                ) { loaded ->
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        ShoppingModeItems(
                            data = loaded,
                            uiState = uiState,
                            onSetBought = { shown, bought -> actions.onSetBought(shown.item, bought) },
                            onOpen = { itemId ->
                                onSeen(itemId)
                                itemSheet.openItem(itemId)
                            },
                        )
                    }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        ItemSheet(state = itemSheet, uiState = uiState, actions = actions)
    }
}

@Composable
private fun ShoppingModeTopBar(
    uiState: ShoppingListUiState,
    onDone: () -> Unit,
) {
    val data = uiState.data
    val toBuy = data?.let { loaded -> uiState.groups(loaded).toBuy.sumOf { it.items.size } }
    TopBar(
        title = data?.shown?.list?.name ?: stringResource(Res.string.shopping_list_list_title),
        subtitle = toBuy?.let { pluralStringResource(Res.plurals.shopping_list_lists_open_item_count, it, it) },
        actions = {
            Button(
                text = stringResource(Res.string.shopping_list_shopping_mode_done),
                onClick = onDone,
                modifier = Modifier.padding(end = NhaSpacing.space2),
            )
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun ShoppingModeItems(
    data: ListScreenData,
    uiState: ShoppingListUiState,
    onSetBought: (ShownItem, Boolean) -> Unit,
    onOpen: (String) -> Unit,
) {
    val groups = uiState.groups(data)
    val row: @Composable LazyItemScope.(ShownItem) -> Unit = { shown ->
        ItemRow(
            shown = shown,
            mayTick = uiState.mayChangeItems,
            onSetBought = { onSetBought(shown, it) },
            onOpen = { onOpen(shown.item.id) },
            size = ItemRowSize.Large,
            isNew = uiState.isNew(shown.item),
            modifier = sliding(),
        )
    }
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = NhaSpacing.space6)) {
        groups.toBuy.forEach { group ->
            heading(key = "category-${group.category.key}") { stringResource(categoryName(group.category)) }
            items(group.items, key = { it.item.id }) { row(it) }
        }
        if (groups.bought.isNotEmpty()) {
            heading(key = "bought") { stringResource(Res.string.shopping_list_list_bought) }
            items(groups.bought, key = { it.item.id }) { row(it) }
        }
    }
}

private fun LazyListScope.heading(
    key: String,
    text: @Composable () -> String,
) {
    item(key = key) { GroupHeading(text = text(), modifier = sliding()) }
}

/**
 * A row's move to its new place, as when its tick is saved and its item goes into Bought: it waits a
 * moment, struck through, then slides; with reduced motion it moves at once.
 */
@Composable
private fun LazyItemScope.sliding(): Modifier =
    if (NhaTheme.reducedMotion) {
        Modifier
    } else {
        Modifier.animateItem(
            placementSpec = tween(NhaDuration.durationSlow, delayMillis = TICKED_PAUSE_MILLIS, easing = NhaEasing.easeInOut),
        )
    }

/** How long a ticked item stays in its place before it slides into Bought; no motion token is a pause. */
private const val TICKED_PAUSE_MILLIS = 600
