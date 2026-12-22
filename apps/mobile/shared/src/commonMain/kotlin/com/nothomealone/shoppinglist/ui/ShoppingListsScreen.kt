package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.shopping_list_lists_category_order
import com.nothomealone.resources.shopping_list_lists_empty
import com.nothomealone.resources.shopping_list_lists_empty_view_only
import com.nothomealone.resources.shopping_list_lists_history
import com.nothomealone.resources.shopping_list_lists_new_list
import com.nothomealone.resources.shopping_list_lists_no_archived
import com.nothomealone.resources.shopping_list_lists_pinned
import com.nothomealone.resources.shopping_list_new_list_create
import com.nothomealone.resources.shopping_list_screens_add_typed
import com.nothomealone.resources.shopping_list_screens_all_archived_text
import com.nothomealone.resources.shopping_list_screens_all_archived_title
import com.nothomealone.resources.shopping_list_screens_archived
import com.nothomealone.resources.shopping_list_screens_archived_count
import com.nothomealone.resources.shopping_list_screens_current
import com.nothomealone.resources.shopping_list_screens_empty_text
import com.nothomealone.resources.shopping_list_screens_empty_title
import com.nothomealone.resources.shopping_list_screens_find
import com.nothomealone.resources.shopping_list_screens_find_archived
import com.nothomealone.resources.shopping_list_screens_find_or_add
import com.nothomealone.resources.shopping_list_screens_getting_lists
import com.nothomealone.resources.shopping_list_screens_list_count
import com.nothomealone.resources.shopping_list_screens_lists_load_failed
import com.nothomealone.resources.shopping_list_screens_load_failed_text
import com.nothomealone.resources.shopping_list_screens_name_your_list
import com.nothomealone.resources.shopping_list_screens_no_archived_text
import com.nothomealone.resources.shopping_list_screens_no_lists
import com.nothomealone.resources.shopping_list_screens_no_match
import com.nothomealone.resources.shopping_list_screens_other_lists
import com.nothomealone.resources.shopping_list_screens_title
import com.nothomealone.resources.shopping_list_screens_to_buy
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shoppinglist.CategoryOrderRoute
import com.nothomealone.shoppinglist.ShoppingHistoryRoute
import com.nothomealone.shoppinglist.ShoppingListRoute
import com.nothomealone.shoppinglist.ShoppingModeRoute
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The Shopping tab's root: [ShoppingListsContent] wired to [viewModel], its notices and the outbox's "Back
 * online" shown as snackbars, and a list made here opened at once.
 */
@Composable
internal fun ShoppingListsScreen(
    navigator: ShellNavigator,
    viewModel: ShoppingListsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    SentNotices(sent = viewModel.sent, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.made.collect { listId -> navigator.push(ShoppingListRoute(listId)) } }
    ShoppingListsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ShoppingListsActions(
                onRefresh = viewModel::refresh,
                onOpenList = { navigator.push(ShoppingListRoute(it)) },
                onCreate = viewModel::onCreate,
                onDismissDropped = viewModel::onDismissDropped,
                list = viewModel.list,
                links =
                    ListLinks(
                        onShop = { navigator.push(ShoppingModeRoute(it.id)) },
                        onOpenHistory = { navigator.push(ShoppingHistoryRoute) },
                        onOpenCategoryOrder = { navigator.push(CategoryOrderRoute) },
                    ),
            ),
        itemActionsOf = { rememberListItemActions(it, navigator, snackbar) },
    )
}

/** What the lists screen's controls do: [ShoppingListsScreen] wires them; tests pass only those they follow. */
internal class ShoppingListsActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpenList: (String) -> Unit = {},
    val onCreate: (name: String, isPrivate: Boolean) -> Unit = { _, _ -> },
    val onDismissDropped: () -> Unit = {},
    val list: ListActions = ListActions(),
    val links: ListLinks = ListLinks(),
)

/** Which lists show. */
private enum class ListsView { Current, Archived }

private enum class ListsPanel { Options, New, Dropped }

/** Which lists show, and which panel is open: one of the screen's, or one of a list's. */
@Stable
private class ListsScreenState(
    view: ListsView,
) {
    var view by mutableStateOf(view)
    var panel: ListsPanel? by mutableStateOf(null)

    /** The list whose options were opened last, kept for the sheet they may lead to. */
    var list: ShoppingList? by mutableStateOf(null)
    var listPanel: ListPanel? by mutableStateOf(null)

    fun openOptions(list: ShoppingList) {
        this.list = list
        panel = null
        listPanel = ListPanel.Options
    }
}

/**
 * The lists as drawn from [uiState]: the current ones, pinned first, or the archived ones, the last put away
 * first. The dock's field finds a list or adds the one typed, and the plus opens the new list's form. Holding a
 * row opens the list's options. Offline, or from the phone's copy, finding still works and the changes are away.
 */
@Composable
internal fun ShoppingListsContent(
    uiState: ShoppingListsUiState,
    actions: ShoppingListsActions,
    snackbar: SnackbarHostState,
    itemActionsOf: @Composable (ShoppingList) -> ItemActions? = { null },
) {
    var savedView by rememberSaveable { mutableStateOf(ListsView.Current) }
    val state = remember { ListsScreenState(savedView) }
    LaunchedEffect(state.view) { savedView = state.view }
    val find = rememberFindText()
    val itemActions = state.list?.let { itemActionsOf(it) }
    val archived = state.view == ListsView.Archived
    ScreenLayout(
        title = stringResource(Res.string.shopping_list_screens_title),
        status =
            shoppingStatus(
                state = uiState.lists,
                offline = uiState.offline,
                fromOfflineCopy = uiState.fromOfflineCopy,
                outbox = uiState.outbox,
                loading = stringResource(Res.string.shopping_list_screens_getting_lists),
                ready = { if (archived) archivedStatus(uiState.archivedCount) else currentStatus(uiState.current) },
            ),
        filters =
            if (archived) {
                {
                    ChipRow {
                        ActiveFilterChip(
                            text = stringResource(Res.string.shopping_list_screens_archived),
                            onRemove = { state.view = ListsView.Current },
                        )
                    }
                }
            } else {
                null
            },
        dock = { dock -> ListsDock(dock, state, find, uiState, actions, itemActions, snackbar) },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            ListsBody(uiState, state, onOpen = actions.onOpenList, padding = padding)
        }
    }
    itemActions?.OpenSheet()
}

@Composable
private fun currentStatus(current: List<ShoppingList>): String {
    if (current.isEmpty()) return stringResource(Res.string.shopping_list_screens_no_lists)
    val toBuy = current.sumOf { it.openItemCount }
    val lists = pluralStringResource(Res.plurals.shopping_list_screens_list_count, current.size, current.size)
    return "$lists · ${pluralStringResource(Res.plurals.shopping_list_screens_to_buy, toBuy, toBuy)}"
}

@Composable
private fun archivedStatus(count: Int): String =
    if (count == 0) {
        stringResource(Res.string.shopping_list_lists_no_archived)
    } else {
        pluralStringResource(Res.plurals.shopping_list_screens_archived_count, count, count)
    }

@Composable
private fun ListsBody(
    uiState: ShoppingListsUiState,
    state: ListsScreenState,
    onOpen: (String) -> Unit,
    padding: PaddingValues,
) {
    val archived = state.view == ListsView.Archived
    val shown = if (archived) uiState.archived else uiState.current
    when {
        uiState.lists == LoadState.Loading -> {
            LoadingRows()
        }

        uiState.lists is LoadState.Error -> {
            ShoppingMessage(
                icon = Res.drawable.ic_shopping_basket,
                title = stringResource(Res.string.shopping_list_screens_lists_load_failed),
                text = stringResource(Res.string.shopping_list_screens_load_failed_text),
                padding = padding,
            )
        }

        shown.isEmpty() && uiState.outbox.dropped.isEmpty() -> {
            if (archived) {
                ShoppingMessage(
                    icon = Res.drawable.ic_archive,
                    title = stringResource(Res.string.shopping_list_lists_no_archived),
                    text = stringResource(Res.string.shopping_list_screens_no_archived_text),
                    padding = padding,
                )
            } else {
                NoCurrentLists(uiState, padding)
            }
        }

        else -> {
            val dropped = uiState.outbox.dropped
            SectionedList(
                sections = if (archived) archivedSections(uiState.archived) else currentSections(uiState.current),
                keyOf = { it.id },
                padding = padding,
                before =
                    if (dropped.isEmpty()) {
                        null
                    } else {
                        { DroppedChangesRow(dropped, onOpen = { state.panel = ListsPanel.Dropped }) }
                    },
            ) { list ->
                if (archived) {
                    ArchivedListRow(list, onOpen = { onOpen(list.id) }, onOptions = { state.openOptions(list) })
                } else {
                    ListRow(list, onOpen = { onOpen(list.id) }, onOptions = { state.openOptions(list) })
                }
            }
        }
    }
}

@Composable
private fun currentSections(lists: List<ShoppingList>): List<RowsSection<ShoppingList>> {
    val (pinned, others) = lists.partition { it.pinned }
    return listOf(
        RowsSection("pinned", stringResource(Res.string.shopping_list_lists_pinned), pinned),
        RowsSection("others", stringResource(Res.string.shopping_list_screens_other_lists), others),
    )
}

/** Many archived lists go under the years they were put away in. */
private fun archivedSections(lists: List<ShoppingList>): List<RowsSection<ShoppingList>> {
    if (lists.size <= ROWS_WITHOUT_COUNTS) return listOf(RowsSection("archived", null, lists))
    val timeZone = TimeZone.currentSystemDefault()
    return lists
        .groupBy { it.archivedAt?.toLocalDateTime(timeZone)?.year }
        .map { (year, some) -> RowsSection("archived-$year", year?.toString(), some) }
}

@Composable
private fun NoCurrentLists(
    uiState: ShoppingListsUiState,
    padding: PaddingValues,
) {
    val mayCreate = uiState.permissions.mayCreateList
    val (title, text) =
        when {
            !mayCreate -> {
                Res.string.shopping_list_lists_empty to Res.string.shopping_list_lists_empty_view_only
            }

            uiState.archivedCount > 0 -> {
                Res.string.shopping_list_screens_all_archived_title to
                    Res.string.shopping_list_screens_all_archived_text
            }

            else -> {
                Res.string.shopping_list_screens_empty_title to Res.string.shopping_list_screens_empty_text
            }
        }
    ShoppingMessage(Res.drawable.ic_shopping_basket, stringResource(title), stringResource(text), padding)
}

@Composable
private fun ListsDock(
    dock: DockState,
    state: ListsScreenState,
    find: FindText,
    uiState: ShoppingListsUiState,
    actions: ShoppingListsActions,
    itemActions: ItemActions?,
    snackbar: SnackbarHostState,
) {
    val archived = state.view == ListsView.Archived
    val mayAdd = !archived && uiState.permissions.mayCreateList && !uiState.needsConnection && uiState.data != null
    val onAdd: (String) -> Unit = { name ->
        find.clear()
        actions.onCreate(name, false)
    }
    MainScreenDock(
        state = dock,
        snackbar = snackbar,
        panel = openPanel(state, find, uiState, actions, itemActions, onAdd = onAdd.takeIf { mayAdd }),
    ) {
        val onOptions = { state.panel = ListsPanel.Options }
        if (uiState.lists is LoadState.Error) {
            TryAgainRow(actions.onRefresh, onOptions)
        } else {
            DockFieldRow(
                state = find.input,
                placeholder =
                    stringResource(
                        when {
                            archived -> Res.string.shopping_list_screens_find_archived
                            !mayAdd -> Res.string.shopping_list_screens_find
                            uiState.current.isEmpty() -> Res.string.shopping_list_screens_name_your_list
                            else -> Res.string.shopping_list_screens_find_or_add
                        },
                    ),
                sendLabel = stringResource(Res.string.shopping_list_new_list_create),
                onSend = onAdd.takeIf { mayAdd },
                onOptions = onOptions,
                fullForm =
                    if (mayAdd) {
                        DockAction(stringResource(Res.string.shopping_list_lists_new_list)) { state.panel = ListsPanel.New }
                    } else {
                        null
                    },
                maxLength = LIST_NAME_MAX_LENGTH,
            )
        }
    }
}

/** "Try again", which loads again once at a time. */
@Composable
internal fun TryAgainRow(
    onRefresh: suspend () -> Unit,
    onOptions: (() -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    DockTryAgainRow(
        onClick = {
            scope.launch {
                busy = true
                try {
                    onRefresh()
                } finally {
                    busy = false
                }
            }
        },
        onOptions = onOptions,
        busy = busy,
    )
}

@Composable
private fun openPanel(
    state: ListsScreenState,
    find: FindText,
    uiState: ShoppingListsUiState,
    actions: ShoppingListsActions,
    itemActions: ItemActions?,
    onAdd: ((String) -> Unit)?,
): DockPanel? {
    val close = { state.panel = null }
    val listPanel = state.listPanel
    // As it is now: another member may have renamed or deleted it.
    val list = state.list?.let { opened -> uiState.data?.lists?.firstOrNull { it.id == opened.id } }
    return when {
        listPanel != null && list != null -> {
            listPanel(
                panel = listPanel,
                list = list,
                permissions = uiState.permissions,
                needsConnection = uiState.needsConnection,
                actions = actions.list,
                links = actions.links,
                itemActions = itemActions,
                onPanel = { state.listPanel = it },
            )
        }

        state.panel == ListsPanel.Options -> {
            optionsPanel(state, actions.links, onClose = close)
        }

        state.panel == ListsPanel.New -> {
            newListPanel(onCreate = actions.onCreate, onClose = close)
        }

        state.panel == ListsPanel.Dropped && uiState.outbox.dropped.isNotEmpty() -> {
            droppedChangesPanel(uiState.outbox.dropped, onDismiss = actions.onDismissDropped, onClose = close)
        }

        find.open && uiState.data != null -> {
            foundPanel(find, state, uiState, onOpen = actions.onOpenList, onAdd = onAdd)
        }

        else -> {
            null
        }
    }
}

@Composable
private fun optionsPanel(
    state: ListsScreenState,
    links: ListLinks,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.shopping_list_screens_title)
    val labels =
        mapOf(
            ListsView.Current to stringResource(Res.string.shopping_list_screens_current),
            ListsView.Archived to stringResource(Res.string.shopping_list_screens_archived),
        )
    val view = state.view

    fun closeThen(act: () -> Unit): () -> Unit =
        {
            onClose()
            act()
        }
    return DockPanel(key = "lists-options", title = title, onClose = onClose) {
        PanelTitle(title)
        SegmentedControl(
            options = ListsView.entries,
            selected = view,
            onSelectedChange = { closeThen { state.view = it }() },
            optionLabel = { labels.getValue(it) },
        )
        OptionRow(
            text = stringResource(Res.string.shopping_list_lists_history),
            icon = Res.drawable.ic_history,
            onClick = closeThen(links.onOpenHistory),
        )
        OptionRow(
            text = stringResource(Res.string.shopping_list_lists_category_order),
            icon = Res.drawable.ic_list_ordered,
            onClick = closeThen(links.onOpenCategoryOrder),
        )
    }
}

/** Over the field while the member types: the lists of that name, then adding one ([onAdd]) when they may. */
@Composable
private fun foundPanel(
    find: FindText,
    state: ListsScreenState,
    uiState: ShoppingListsUiState,
    onOpen: (String) -> Unit,
    onAdd: ((String) -> Unit)?,
): DockPanel {
    val text = find.text
    val archived = state.view == ListsView.Archived
    val found = (if (archived) uiState.archived else uiState.current).filter { it.name.contains(text, ignoreCase = true) }.take(FOUND_SHOWN)
    val title =
        stringResource(
            when {
                archived -> Res.string.shopping_list_screens_find_archived
                onAdd == null -> Res.string.shopping_list_screens_find
                else -> Res.string.shopping_list_screens_find_or_add
            },
        )

    fun open(list: ShoppingList) {
        find.clear()
        onOpen(list.id)
    }

    fun options(list: ShoppingList) {
        find.clear()
        state.openOptions(list)
    }
    return DockPanel(key = "lists-found", title = title, onClose = find::close, keepsTyping = true) {
        found.forEach { list ->
            if (archived) {
                ArchivedListRow(list, onOpen = { open(list) }, onOptions = { options(list) })
            } else {
                ListRow(list, onOpen = { open(list) }, onOptions = { options(list) })
            }
        }
        if (onAdd != null) {
            OptionRow(
                text = stringResource(Res.string.shopping_list_screens_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = { onAdd(text) },
            )
        } else if (found.isEmpty()) {
            PanelText(stringResource(Res.string.shopping_list_screens_no_match))
        }
    }
}

/** How many matches show over the field, so "Add …" stays in sight. */
internal const val FOUND_SHOWN = 5
