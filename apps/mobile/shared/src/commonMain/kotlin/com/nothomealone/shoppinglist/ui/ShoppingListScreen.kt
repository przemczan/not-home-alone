package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.shopping_list_clear_bought_button
import com.nothomealone.resources.shopping_list_list_archived_notice
import com.nothomealone.resources.shopping_list_list_bought
import com.nothomealone.resources.shopping_list_list_empty
import com.nothomealone.resources.shopping_list_list_empty_title
import com.nothomealone.resources.shopping_list_list_empty_view_only
import com.nothomealone.resources.shopping_list_list_load_failed
import com.nothomealone.resources.shopping_list_list_loading
import com.nothomealone.resources.shopping_list_list_menu_restore
import com.nothomealone.resources.shopping_list_list_title
import com.nothomealone.resources.shopping_list_list_view_only
import com.nothomealone.resources.shopping_list_lists_open_item_count
import com.nothomealone.resources.shopping_list_shopping_mode_label
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shoppinglist.CategoryOrderRoute
import com.nothomealone.shoppinglist.ShoppingHistoryRoute
import com.nothomealone.shoppinglist.ShoppingModeRoute
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 6.2–6.5, one list: [ShoppingListContent] wired to [viewModel], its notices and the outbox's
 * "Back online" shown as snackbars. Leaving the list sends a clear still waiting for its snackbar;
 * deleting the list goes back.
 */
@Composable
internal fun ShoppingListScreen(
    listId: String,
    navigator: ShellNavigator,
    viewModel: ShoppingListViewModel = koinViewModel { parametersOf(listId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(
        notices = viewModel.notices,
        snackbar = snackbar,
        onUndoArchive = viewModel::onRestore,
        onUndoClear = viewModel::onUndoClear,
        onClearKept = viewModel::onClearKept,
    )
    SentNotices(sent = viewModel.sent, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.deleted.collect { navigator.back() } }
    DisposableEffect(viewModel) { onDispose(viewModel::onLeave) }
    val itemActions =
        uiState.data
            ?.shown
            ?.list
            ?.let { rememberListItemActions(it, navigator, snackbar) }
    ShoppingListContent(
        uiState = uiState,
        snackbar = snackbar,
        itemActions = itemActions,
        actions =
            ShoppingListActions(
                onRefresh = viewModel::refresh,
                onBack = navigator::back,
                onShoppingMode = { navigator.push(ShoppingModeRoute(listId)) },
                onAdd = viewModel::onAdd,
                onSetBought = viewModel::onSetBought,
                onEdit = viewModel::onEdit,
                onDeleteItem = viewModel::onDeleteItem,
                onSetFavourite = viewModel::onSetFavourite,
                onSetBoughtOpen = viewModel::onSetBoughtOpen,
                onClearBought = viewModel::onClearBought,
                onDismissDropped = viewModel::onDismissDropped,
                onOpenCategoryOrder = { navigator.push(CategoryOrderRoute) },
                onOpenHistory = { navigator.push(ShoppingHistoryRoute) },
                list =
                    ListActions(
                        onRename = viewModel::onRename,
                        onSetPinned = viewModel::onSetPinned,
                        onShare = viewModel::onShare,
                        onArchive = viewModel::onArchive,
                        onRestore = viewModel::onRestore,
                        onDelete = viewModel::onDelete,
                    ),
            ),
    )
}

/** The actions other modules offer on [list], under its name; none on a private list. */
@Composable
internal fun rememberListItemActions(
    list: ShoppingList,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter = koinInject(),
): ItemActions =
    rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.SHOPPING_LIST, list.id), list.name),
        private = list.isPrivate,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )

/** What one list's controls do: [ShoppingListScreen] wires them; tests pass only those they follow. */
internal class ShoppingListActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onBack: () -> Unit = {},
    val onShoppingMode: () -> Unit = {},
    val onAdd: (NewItem) -> Unit = {},
    val onSetBought: (ShoppingItem, Boolean) -> Unit = { _, _ -> },
    val onEdit: (ShoppingItem, ItemChanges) -> Unit = { _, _ -> },
    val onDeleteItem: (ShoppingItem) -> Unit = {},
    val onSetFavourite: (name: String, favourite: Boolean) -> Unit = { _, _ -> },
    val onSetBoughtOpen: (Boolean) -> Unit = {},
    val onClearBought: () -> Unit = {},
    val onDismissDropped: () -> Unit = {},
    /** The overflow's Category order and History and favourites, as on the lists screen. */
    val onOpenCategoryOrder: () -> Unit = {},
    val onOpenHistory: () -> Unit = {},
    val list: ListActions = ListActions(),
)

/**
 * One list as drawn from [uiState] (design 6.2, docs/shopping-list/decisions/0005): the top bar with the
 * name, the items to buy and "View only" for a member without edit, shopping mode and the list's overflow;
 * the offline or sending bar, the dropped changes' notice (6.7, 6.8) and the archived bar, in that order;
 * quick add pinned under them for a member who may change the items; the items to buy under their
 * categories in the family's order; then the Bought group, which folds, with "Clear bought items" as its
 * last row while open. A row's checkbox ticks the item, the rest opens the item sheet. The overflow holds the
 * [itemActions] other modules offer on the list, whose sheets open here.
 */
@Composable
internal fun ShoppingListContent(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    itemActions: ItemActions? = null,
) {
    val scope = rememberCoroutineScope()
    val itemSheet = rememberItemSheetState()
    val renameSheet = rememberBottomSheetState()
    var confirming by remember { mutableStateOf<ListConfirmation?>(null) }
    val quickAdd = rememberQuickAddState()
    val data = uiState.data
    Box(modifier = modifier.fillMaxSize()) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(NhaTheme.colors.background)
                    .hidesQuickAddSuggestionsOnTapOutside(quickAdd),
        ) {
            ListTopBar(
                uiState = uiState,
                actions = actions,
                itemActions = itemActions,
                onRename = { scope.launch { renameSheet.show() } },
                onConfirm = { confirming = it },
            )
            OutboxBanner(offline = uiState.offline, outbox = uiState.outbox)
            DroppedChangesNotice(
                dropped = uiState.outbox.dropped,
                onDismiss = actions.onDismissDropped,
                modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space3),
            )
            data?.shown?.list?.takeIf { it.archived }?.let { list ->
                ArchivedBar(
                    mayRestore = uiState.permissions.mayArchiveOrRestore(list),
                    needsConnection = uiState.needsConnection,
                    onRestore = { actions.list.onRestore(list) },
                    modifier = if (uiState.outbox.dropped.isEmpty()) Modifier else Modifier.padding(top = NhaSpacing.space3),
                )
            }
            if (uiState.mayChangeItems) {
                QuickAdd(state = quickAdd, suggestions = uiState.suggestions, onAdd = actions.onAdd, onMoreDetails = itemSheet::openNew)
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.list,
                    errorTitle = stringResource(Res.string.shopping_list_list_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { ListsSkeleton(label = stringResource(Res.string.shopping_list_list_loading)) },
                    isEmpty = { it.shown.items.isEmpty() },
                    empty = { NoItems(mayChangeItems = uiState.mayChangeItems) },
                ) { loaded ->
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        Items(data = loaded, uiState = uiState, actions = actions, onOpen = itemSheet::openItem)
                    }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        ItemSheet(state = itemSheet, uiState = uiState, actions = actions)
        RenameListSheet(
            state = renameSheet,
            list = data?.shown?.list,
            needsConnection = uiState.needsConnection,
            onRename = actions.list.onRename,
        )
        ListConfirmationDialogs(confirming = confirming, onClose = { confirming = null }, actions = actions.list)
        itemActions?.OpenSheet()
    }
}

@Composable
private fun ListTopBar(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    itemActions: ItemActions?,
    onRename: () -> Unit,
    onConfirm: (ListConfirmation) -> Unit,
) {
    val data = uiState.data
    val toBuy = data?.let { loaded -> uiState.groups(loaded).toBuy.sumOf { it.items.size } }
    val viewOnly = stringResource(Res.string.shopping_list_list_view_only)
    TopBar(
        title = data?.shown?.list?.name ?: stringResource(Res.string.shopping_list_list_title),
        subtitle =
            toBuy?.let {
                val count = pluralStringResource(Res.plurals.shopping_list_lists_open_item_count, it, it)
                if (uiState.permissions.canEdit) count else "$count · $viewOnly"
            },
        navigation = { TopBarBackButton(onClick = actions.onBack) },
        actions = {
            IconButton(
                icon = Res.drawable.ic_shopping_basket,
                contentDescription = stringResource(Res.string.shopping_list_shopping_mode_label),
                onClick = actions.onShoppingMode,
            )
            val list = data?.shown?.list
            if (list != null) {
                ListMenu(
                    list = list,
                    permissions = uiState.permissions,
                    needsConnection = uiState.needsConnection,
                    itemActions = itemActions,
                    actions = actions.list,
                    onRename = onRename,
                    onConfirm = onConfirm,
                    onOpenCategoryOrder = actions.onOpenCategoryOrder,
                    onOpenHistory = actions.onOpenHistory,
                )
            }
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun Items(
    data: ListScreenData,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    onOpen: (String) -> Unit,
) {
    val groups = uiState.groups(data)
    val row: @Composable (ShownItem) -> Unit = { shown ->
        ItemRow(
            shown = shown,
            mayTick = uiState.mayChangeItems,
            onSetBought = { actions.onSetBought(shown.item, it) },
            onOpen = { onOpen(shown.item.id) },
        )
    }
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = NhaSpacing.space6)) {
        groups.toBuy.forEach { group ->
            item(key = "category-${group.category.key}") { GroupHeading(stringResource(categoryName(group.category))) }
            items(group.items, key = { it.item.id }) { row(it) }
        }
        if (groups.bought.isNotEmpty()) {
            boughtGroup(bought = groups.bought, uiState = uiState, actions = actions, row = row)
        }
    }
}

/**
 * The Bought group: its heading, which opens and folds it, and while open its rows, then Clear bought items
 * for a member who may clear them, off without a connection.
 */
private fun LazyListScope.boughtGroup(
    bought: List<ShownItem>,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    row: @Composable (ShownItem) -> Unit,
) {
    item(key = "bought") {
        ListRow(
            title = stringResource(Res.string.shopping_list_list_bought),
            trailing = {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                    Badge(text = bought.size.toString())
                    Icon(
                        icon = if (uiState.boughtOpen) Res.drawable.ic_chevron_up else Res.drawable.ic_chevron_down,
                        contentDescription = null,
                        size = NhaSpacing.space5,
                    )
                }
            },
            onClick = { actions.onSetBoughtOpen(!uiState.boughtOpen) },
            modifier = Modifier.padding(top = NhaSpacing.space2),
        )
    }
    if (!uiState.boughtOpen) return
    items(bought, key = { it.item.id }) { row(it) }
    val list = uiState.data?.shown?.list
    if (list != null && uiState.permissions.mayClearBought(list)) {
        item(key = "clear-bought") {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space1),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            ) {
                Button(
                    text = stringResource(Res.string.shopping_list_clear_bought_button),
                    onClick = actions.onClearBought,
                    variant = ButtonVariant.DangerGhost,
                    enabled = !uiState.needsConnection,
                    leadingIcon = Res.drawable.ic_trash_2,
                )
                if (uiState.needsConnection) NeedsConnectionHint(modifier = Modifier.padding(horizontal = NhaSpacing.space2))
            }
        }
    }
}

/**
 * "This list is archived." under the top bar, the width of the screen in the neutral tone, with Restore
 * for a member who [mayRestore] it, off without a connection. It can't be dismissed.
 */
@Composable
private fun ArchivedBar(
    mayRestore: Boolean,
    needsConnection: Boolean,
    onRestore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val hairline = colors.border
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .background(colors.muted)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.padding(start = NhaSpacing.space4, end = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_archive, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
        Text(
            text = stringResource(Res.string.shopping_list_list_archived_notice),
            style = NhaTheme.typography.caption,
            color = colors.foreground,
            modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space2Point5),
        )
        if (mayRestore) {
            Button(
                text = stringResource(Res.string.shopping_list_list_menu_restore),
                onClick = onRestore,
                variant = ButtonVariant.Ghost,
                enabled = !needsConnection,
            )
        }
    }
}

/** A category's or Bought's heading over its rows, in the list and in shopping mode. */
@Composable
internal fun GroupHeading(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.label,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/** The empty list: its adding hint for a member who [mayChangeItems], else that the list is empty. */
@Composable
internal fun NoItems(mayChangeItems: Boolean) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_shopping_cart,
            title = stringResource(Res.string.shopping_list_list_empty_title),
            text =
                stringResource(
                    if (mayChangeItems) Res.string.shopping_list_list_empty else Res.string.shopping_list_list_empty_view_only,
                ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
