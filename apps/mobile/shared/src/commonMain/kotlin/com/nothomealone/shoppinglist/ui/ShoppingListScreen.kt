package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.shopping_list_item_add
import com.nothomealone.resources.shopping_list_list_add_item
import com.nothomealone.resources.shopping_list_list_bought
import com.nothomealone.resources.shopping_list_list_screen_add_with_details
import com.nothomealone.resources.shopping_list_list_screen_empty_text
import com.nothomealone.resources.shopping_list_list_screen_empty_title
import com.nothomealone.resources.shopping_list_list_screen_empty_view_only_text
import com.nothomealone.resources.shopping_list_list_screen_find_item
import com.nothomealone.resources.shopping_list_list_screen_jump_to_category
import com.nothomealone.resources.shopping_list_list_title
import com.nothomealone.resources.shopping_list_list_view_only
import com.nothomealone.resources.shopping_list_screens_bought
import com.nothomealone.resources.shopping_list_screens_everything_bought
import com.nothomealone.resources.shopping_list_screens_getting_list
import com.nothomealone.resources.shopping_list_screens_list_load_failed
import com.nothomealone.resources.shopping_list_screens_nothing_on_it
import com.nothomealone.resources.shopping_list_screens_to_buy
import com.nothomealone.resources.shopping_list_select_items_selected
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shoppinglist.CategoryOrderRoute
import com.nothomealone.shoppinglist.ShoppingHistoryRoute
import com.nothomealone.shoppinglist.data.ItemChanges
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ROWS_WITHOUT_COUNTS
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SectionFolding
import com.nothomealone.ui.components.SectionJump
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * One list: [ShoppingListContent] wired to [viewModel], its notices and the outbox's "Back online" shown as
 * snackbars. Leaving the list sends a removal still waiting for its snackbar; deleting the list goes back.
 */
@Composable
internal fun ShoppingListScreen(
    listId: String,
    navigator: ShellNavigator,
    viewModel: ShoppingListViewModel = koinViewModel { parametersOf(listId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    OneListEffects(viewModel, snackbar, onDeleted = navigator::back)
    ShoppingListContent(
        uiState = uiState,
        snackbar = snackbar,
        itemActions = itemActionsOf(uiState, navigator, snackbar),
        actions = shoppingListActions(viewModel, navigator),
    )
}

/** What one list does beside drawing: its snackbars, leaving, and [onDeleted] once the list is deleted. */
@Composable
private fun OneListEffects(
    viewModel: ShoppingListViewModel,
    snackbar: SnackbarHostState,
    onDeleted: () -> Unit,
) {
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    SentNotices(sent = viewModel.sent, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.deleted.collect { onDeleted() } }
    DisposableEffect(viewModel) { onDispose(viewModel::onLeave) }
}

@Composable
private fun itemActionsOf(
    uiState: ShoppingListUiState,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
): ItemActions? =
    uiState.data
        ?.shown
        ?.list
        ?.let { rememberListItemActions(it, navigator, snackbar) }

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

/** What the controls of one list do; tests pass only those they follow. */
internal class ShoppingListActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onBack: () -> Unit = {},
    val onAdd: (NewItem) -> Unit = {},
    val onSetBought: (ShoppingItem, Boolean) -> Unit = { _, _ -> },
    val onEdit: (ShoppingItem, ItemChanges) -> Unit = { _, _ -> },
    val onDeleteItem: (ShoppingItem) -> Unit = {},
    /** Deletes these picked items, once asked. */
    val onDeleteItems: (Set<String>) -> Unit = {},
    /** The item open in the dock was deleted by someone else. */
    val onItemGone: () -> Unit = {},
    val onToggleFavourite: (name: String) -> Unit = {},
    val onSetBoughtOpen: (Boolean) -> Unit = {},
    /** Clears these bought items, once asked. */
    val onClearBought: (Set<String>) -> Unit = {},
    val onDismissDropped: () -> Unit = {},
    val list: ListActions = ListActions(),
    val links: ListLinks = ListLinks(),
)

private fun shoppingListActions(
    viewModel: ShoppingListViewModel,
    navigator: ShellNavigator,
) = ShoppingListActions(
    onRefresh = viewModel::refresh,
    onBack = navigator::back,
    onAdd = viewModel::onAdd,
    onSetBought = viewModel::onSetBought,
    onEdit = viewModel::onEdit,
    onDeleteItem = viewModel::onDeleteItem,
    onDeleteItems = viewModel::onDeleteItems,
    onItemGone = viewModel::onItemGone,
    onToggleFavourite = viewModel::onToggleFavourite,
    onSetBoughtOpen = viewModel::onSetBoughtOpen,
    onClearBought = viewModel::onClearBought,
    onDismissDropped = viewModel::onDismissDropped,
    list = viewModel.listActions,
    links =
        ListLinks(
            onOpenHistory = { navigator.push(ShoppingHistoryRoute) },
            onOpenCategoryOrder = { navigator.push(CategoryOrderRoute) },
        ),
)

/**
 * One list as drawn from [uiState]: the items to buy under their categories in the family's order, then the bought
 * ones, which fold away. The dock's field finds an item or adds the one typed, and the plus opens the full form. A
 * row's circle ticks the item, a tap opens it. While selecting, a tap picks it to delete instead. An archived list, or
 * one the member may only see, is read-only.
 */
@Composable
internal fun ShoppingListContent(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    snackbar: SnackbarHostState,
    itemActions: ItemActions? = null,
) {
    val panels = rememberOneListPanels()
    val find = rememberFindText()
    val jump = remember { SectionJump() }
    val data = uiState.data
    val selection = rememberItemSelection(uiState)
    ScreenLayout(
        title = data?.shown?.list?.name ?: stringResource(Res.string.shopping_list_list_title),
        status = listStatus(uiState) { if (selection.active) selectionStatus(selection) else itemsStatus(uiState) },
        onBack = if (selection.active) selection::end else actions.onBack,
        dock = { dock -> ListDock(dock, panels, find, jump, selection, uiState, actions, itemActions, snackbar) },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            OneListBody(uiState, padding) { groups ->
                SectionedList(
                    sections = categorySections(groups) + boughtSection(groups.bought, selection, uiState, actions),
                    keyOf = { it.item.id },
                    padding = padding,
                    before = droppedRow(uiState, panels),
                    jump = jump,
                ) { shown ->
                    if (selection.active) {
                        SelectableItemRow(shown, selection)
                    } else {
                        ItemRow(shown, uiState.mayChangeItems, uiState.members, itemRowActions(shown, uiState, panels, actions))
                    }
                }
            }
        }
    }
    itemActions?.OpenSheet()
}

@Composable
private fun selectionStatus(selection: ItemSelection): String =
    pluralStringResource(Res.plurals.shopping_list_select_items_selected, selection.picked.size, selection.picked.size)

@Composable
private fun itemsStatus(uiState: ShoppingListUiState): String {
    val data = uiState.data ?: return ""
    val list = data.shown.list
    if (list.archived) return archivedOn(list)
    val groups = uiState.groups(data)
    val counts =
        when {
            groups.isEmpty -> {
                stringResource(Res.string.shopping_list_screens_nothing_on_it)
            }

            groups.left == 0 -> {
                stringResource(Res.string.shopping_list_screens_everything_bought)
            }

            else -> {
                val toBuy = pluralStringResource(Res.plurals.shopping_list_screens_to_buy, groups.left, groups.left)
                "$toBuy · ${pluralStringResource(Res.plurals.shopping_list_screens_bought, groups.bought.size, groups.bought.size)}"
            }
        }
    return if (uiState.permissions.canEdit) counts else "$counts · ${stringResource(Res.string.shopping_list_list_view_only)}"
}

/** The spinner while it loads, what went wrong, that there is nothing yet, or [items]. */
@Composable
private fun OneListBody(
    uiState: ShoppingListUiState,
    padding: PaddingValues,
    items: @Composable (ListGroups) -> Unit,
) {
    val data = uiState.data
    val groups = data?.let(uiState::groups)
    when {
        uiState.list is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_shopping_basket,
                title = stringResource(Res.string.shopping_list_screens_list_load_failed),
                text = stringResource(loadErrorReason(uiState.list.cause)),
                padding = padding,
            )
        }

        groups == null -> {
            ScreenLoading(padding)
        }

        groups.isEmpty && uiState.outbox.dropped.isEmpty() -> {
            ScreenMessage(
                icon = Res.drawable.ic_shopping_basket,
                title = stringResource(Res.string.shopping_list_list_screen_empty_title),
                text =
                    stringResource(
                        if (uiState.mayChangeItems) {
                            Res.string.shopping_list_list_screen_empty_text
                        } else {
                            Res.string.shopping_list_list_screen_empty_view_only_text
                        },
                    ),
                padding = padding,
            )
        }

        else -> {
            items(groups)
        }
    }
}

/** The items to buy, each title saying how many there are. They never fold: someone in that aisle needs them all. */
@Composable
private fun categorySections(groups: ListGroups): List<RowsSection<ShownItem>> =
    groups.toBuy.map { group ->
        RowsSection(
            key = group.category.key,
            title = stringResource(categoryName(group.category)),
            rows = group.items,
            count = group.items.size,
            foldsLong = false,
        )
    }

/** What is bought, folded when long. While selecting nothing folds, so nothing is picked unseen. */
@Composable
private fun boughtSection(
    bought: List<ShownItem>,
    selection: ItemSelection,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
): RowsSection<ShownItem> =
    RowsSection(
        key = "bought",
        title = stringResource(Res.string.shopping_list_list_bought),
        rows = bought,
        count = bought.size,
        folding = SectionFolding(uiState.boughtOpen, actions.onSetBoughtOpen).takeUnless { selection.active },
        foldsLong = !selection.active,
    )

/** The row over the items that names the dropped changes, or null without any. */
private fun droppedRow(
    uiState: ShoppingListUiState,
    panels: OneListPanels,
): (@Composable () -> Unit)? {
    val dropped = uiState.outbox.dropped
    return if (dropped.isEmpty()) null else ({ DroppedChangesRow(dropped, onOpen = { panels.dropped = true }) })
}

/** Holding an item opens its options only where the member may change the items: there are none otherwise. */
private fun itemRowActions(
    shown: ShownItem,
    uiState: ShoppingListUiState,
    panels: OneListPanels,
    actions: ShoppingListActions,
) = ItemRowActions(
    onSetBought = { actions.onSetBought(shown.item, it) },
    onOpen = { panels.item = ItemPanel.Opened(shown.item) },
    onOptions = { panels.item = ItemPanel.Options(shown.item) }.takeIf { uiState.mayChangeItems },
)

@Composable
private fun ListDock(
    dock: DockState,
    panels: OneListPanels,
    find: FindText,
    jump: SectionJump,
    selection: ItemSelection,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    itemActions: ItemActions?,
    snackbar: SnackbarHostState,
) {
    var jumping by remember { mutableStateOf(false) }
    val data = uiState.data
    val list = data?.shown?.list
    // Before the list loads the field already takes what will be added.
    val adding = if (list == null) uiState.permissions.canEdit else uiState.mayChangeItems
    val placeholder =
        stringResource(if (adding) Res.string.shopping_list_list_add_item else Res.string.shopping_list_list_screen_find_item)
    val groups = data?.let(uiState::groups)
    val onOptions = { panels.list = ListPanel.Options }.takeIf { list != null }
    val nextStep = if (selection.active) null else nextStep(groups, onJump = { jumping = true })
    val panel =
        when {
            list != null && panels.isOpen(uiState) -> openPanel(panels, list, uiState, actions, itemActions, selection)
            jumping && groups != null -> jumpPanel(groups, onJump = { jump.to = it }, onClose = { jumping = false })
            find.open && data != null -> foundPanel(placeholder, find, data, uiState, panels, actions)
            else -> null
        }
    Dock(state = dock, snackbar = snackbar, nextStep = nextStep, panel = panel) {
        when {
            uiState.list is LoadState.Error -> {
                TryAgainRow(actions.onRefresh)
            }

            selection.active -> {
                SelectionDockRow(selection, onDelete = { panels.deleting = it })
            }

            list != null && list.archived && !uiState.needsConnection && uiState.permissions.mayArchiveOrRestore(list) -> {
                RestoreListRow(onRestore = { actions.list.onRestore(list) }, onOptions = onOptions)
            }

            else -> {
                DockFieldRow(
                    state = find.input,
                    onFocus = find::reopen,
                    placeholder = placeholder,
                    sendLabel = stringResource(Res.string.shopping_list_item_add),
                    onSend = { text: String -> actions.onAdd(NewItem(text)) }.takeIf { uiState.mayChangeItems },
                    onOptions = onOptions,
                    fullForm =
                        if (uiState.mayChangeItems) {
                            DockAction(
                                stringResource(Res.string.shopping_list_list_screen_add_with_details),
                            ) { panels.item = ItemPanel.New }
                        } else {
                            null
                        },
                    maxLength = ITEM_NAME_MAX_LENGTH,
                )
            }
        }
    }
}

/** On a long list, getting to a category. */
@Composable
private fun nextStep(
    groups: ListGroups?,
    onJump: () -> Unit,
): DockNextStep? =
    if (groups != null && groups.toBuy.size > 1 && groups.left > ROWS_WITHOUT_COUNTS) {
        DockNextStep(stringResource(Res.string.shopping_list_list_screen_jump_to_category), Res.drawable.ic_list, onJump)
    } else {
        null
    }

@Composable
private fun jumpPanel(
    groups: ListGroups,
    onJump: (key: String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.shopping_list_list_screen_jump_to_category)
    return DockPanel(key = "jump-to-category", title = title, onClose = onClose) {
        PanelTitle(title)
        groups.toBuy.forEach { group ->
            OptionRow(
                text = stringResource(categoryName(group.category)),
                icon = categoryIcon(group.category),
                value = group.items.size.toString(),
                onClick = closeThen { onJump(group.category.key) },
            )
        }
    }
}

@Composable
private fun foundPanel(
    title: String,
    find: FindText,
    data: ListScreenData,
    uiState: ShoppingListUiState,
    panels: OneListPanels,
    actions: ShoppingListActions,
): DockPanel {
    val items = data.shown.items.filterNot { it.item.id in uiState.removedItemIds }

    fun add(item: NewItem) {
        find.clear()
        actions.onAdd(item)
    }
    return itemsFoundPanel(
        title = title,
        find = find,
        found = findItems(items, uiState.suggestions, find.text),
        itemRow = { shown, says ->
            val dock = LocalDockState.current
            val open = {
                find.clear()
                dock.closeThen { panels.item = ItemPanel.Opened(shown.item) }
            }
            ItemRow(
                shown = shown,
                mayTick = uiState.mayChangeItems,
                members = uiState.members,
                actions = ItemRowActions(onSetBought = { actions.onSetBought(shown.item, it) }, onOpen = open),
                says = says,
            )
        },
        onAdd = ::add.takeIf { uiState.mayChangeItems },
    )
}

@Composable
private fun listStatus(
    uiState: ShoppingListUiState,
    ready: @Composable () -> String,
) = shoppingStatus(
    state = uiState.list,
    offline = uiState.offline,
    fromOfflineCopy = uiState.data?.fromOfflineCopy == true,
    outbox = uiState.outbox,
    loading = Res.string.shopping_list_screens_getting_list,
    ready = ready,
)
