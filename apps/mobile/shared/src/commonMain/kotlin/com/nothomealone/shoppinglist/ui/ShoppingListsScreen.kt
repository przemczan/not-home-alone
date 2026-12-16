package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.shopping_list_lists_archived
import com.nothomealone.resources.shopping_list_lists_category_order
import com.nothomealone.resources.shopping_list_lists_empty
import com.nothomealone.resources.shopping_list_lists_empty_description
import com.nothomealone.resources.shopping_list_lists_empty_view_only
import com.nothomealone.resources.shopping_list_lists_history
import com.nothomealone.resources.shopping_list_lists_load_failed
import com.nothomealone.resources.shopping_list_lists_loading
import com.nothomealone.resources.shopping_list_lists_new_list
import com.nothomealone.resources.shopping_list_lists_no_current
import com.nothomealone.resources.shopping_list_lists_title
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.settings.RowDivider
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.shoppinglist.ArchivedListsRoute
import com.nothomealone.shoppinglist.CategoryOrderRoute
import com.nothomealone.shoppinglist.ShoppingHistoryRoute
import com.nothomealone.shoppinglist.ShoppingListRoute
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.states.ScreenState
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Fab
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Design 6.1, the Shopping tab's root: [ShoppingListsContent] wired to [viewModel], its notices and the
 * outbox's "Back online" shown as snackbars, and a list made here opened at once.
 */
@Composable
internal fun ShoppingListsScreen(
    navigator: ShellNavigator,
    viewModel: ShoppingListsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar, onUndoArchive = viewModel::onRestore)
    SentNotices(sent = viewModel.sent, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.made.collect { listId -> navigator.push(ShoppingListRoute(listId)) } }
    ShoppingListsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ShoppingListsActions(
                onRefresh = viewModel::refresh,
                onOpenList = { navigator.push(ShoppingListRoute(it)) },
                onOpenHistory = { navigator.push(ShoppingHistoryRoute) },
                onOpenCategoryOrder = { navigator.push(CategoryOrderRoute) },
                onOpenArchived = { navigator.push(ArchivedListsRoute) },
                onCreate = viewModel::onCreate,
                onDismissDropped = viewModel::onDismissDropped,
                list = viewModel.listActions(),
            ),
    )
}

/** The list actions of [ShoppingListsViewModel], for the long-press sheet. */
internal fun ShoppingListsViewModel.listActions() =
    ListActions(
        onRename = ::onRename,
        onSetPinned = ::onSetPinned,
        onShare = ::onShare,
        onArchive = ::onArchive,
        onRestore = ::onRestore,
        onDelete = ::onDelete,
    )

/** What the lists screen's controls do: [ShoppingListsScreen] wires them; tests pass only those they follow. */
internal class ShoppingListsActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpenList: (String) -> Unit = {},
    val onOpenHistory: () -> Unit = {},
    val onOpenCategoryOrder: () -> Unit = {},
    val onOpenArchived: () -> Unit = {},
    val onCreate: (name: String, isPrivate: Boolean) -> Unit = { _, _ -> },
    val onDismissDropped: () -> Unit = {},
    val list: ListActions = ListActions(),
)

/**
 * The lists as drawn from [uiState] (design 6.1): the current lists, pinned first, each card opening its
 * list and its long-press opening its actions; under them History and favourites, Category order and
 * Archived; and the New list button for a member who may make one. Offline, or from the phone's copy, the
 * changes are off and say "Needs a connection". Offline changes the server dropped are named above the
 * lists until dismissed.
 */
@Composable
internal fun ShoppingListsContent(
    uiState: ShoppingListsUiState,
    actions: ShoppingListsActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val newListSheet = rememberBottomSheetState()
    val listActions = rememberListActionsState()
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TabRootTopBar(title = stringResource(Res.string.shopping_list_lists_title))
            DroppedChangesNotice(
                dropped = uiState.droppedChanges,
                onDismiss = actions.onDismissDropped,
                modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.lists,
                    errorTitle = stringResource(Res.string.shopping_list_lists_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { ListsSkeleton() },
                    isEmpty = { it.lists.isEmpty() },
                    empty = { NoLists(mayCreateList = uiState.permissions.mayCreateList) },
                ) { data ->
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        Lists(
                            data = data,
                            uiState = uiState,
                            actions = actions,
                            onLongPress = listActions::open,
                        )
                    }
                }
                if (uiState.permissions.mayCreateList) {
                    val needsConnection = stringResource(Res.string.shopping_list_offline_needs_connection)
                    Fab(
                        icon = Res.drawable.ic_plus,
                        contentDescription = stringResource(Res.string.shopping_list_lists_new_list),
                        onClick = {
                            scope.launch {
                                if (uiState.needsConnection) snackbar.show(needsConnection) else newListSheet.show()
                            }
                        },
                        modifier = Modifier.align(Alignment.BottomEnd).padding(NhaSpacing.space4).offlineDisabled(uiState.needsConnection),
                    )
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        NewListSheet(state = newListSheet, needsConnection = uiState.needsConnection, onCreate = actions.onCreate)
        ListActionsLayer(
            state = listActions,
            permissions = uiState.permissions,
            needsConnection = uiState.needsConnection,
            actions = actions.list,
        )
    }
}

@Composable
private fun Lists(
    data: ListsScreenData,
    uiState: ShoppingListsUiState,
    actions: ShoppingListsActions,
    onLongPress: (ShoppingList) -> Unit,
) {
    val current = currentLists(data.lists)
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = FAB_ROOM),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        items(current, key = { it.id }) { list ->
            ListCard(
                list = list,
                onOpen = { actions.onOpenList(list.id) },
                onLongPress = if (hasListActions(list, uiState.permissions)) ({ onLongPress(list) }) else null,
            )
        }
        if (current.isEmpty()) {
            item(key = "no-current") {
                Text(
                    text = stringResource(Res.string.shopping_list_lists_no_current),
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.mutedForeground,
                    modifier = Modifier.padding(vertical = NhaSpacing.space4),
                )
            }
        }
        item(key = "links") {
            LinksCard(archivedCount = uiState.archivedCount, actions = actions, modifier = Modifier.padding(top = NhaSpacing.space2))
        }
    }
}

/** History and favourites, Category order and Archived, as the web's header links and its Archived section. */
@Composable
private fun LinksCard(
    archivedCount: Int,
    actions: ShoppingListsActions,
    modifier: Modifier = Modifier,
) {
    Card(modifier = modifier.fillMaxWidth()) {
        LinkRow(Res.drawable.ic_history, stringResource(Res.string.shopping_list_lists_history), onClick = actions.onOpenHistory)
        RowDivider()
        LinkRow(
            Res.drawable.ic_list_ordered,
            stringResource(Res.string.shopping_list_lists_category_order),
            onClick = actions.onOpenCategoryOrder,
        )
        RowDivider()
        LinkRow(
            Res.drawable.ic_archive,
            stringResource(Res.string.shopping_list_lists_archived),
            onClick = actions.onOpenArchived,
            count = archivedCount,
        )
    }
}

@Composable
private fun LinkRow(
    icon: DrawableResource,
    title: String,
    onClick: () -> Unit,
    count: Int = 0,
) {
    ListRow(
        title = title,
        leading = { Icon(icon = icon, contentDescription = null) },
        trailing = {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
                if (count > 0) Badge(text = count.toString())
                ListRowChevron()
            }
        },
        onClick = onClick,
    )
}

@Composable
private fun NoLists(mayCreateList: Boolean) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_list_checks,
            title = stringResource(Res.string.shopping_list_lists_empty),
            text =
                stringResource(
                    if (mayCreateList) Res.string.shopping_list_lists_empty_description else Res.string.shopping_list_lists_empty_view_only,
                ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** Cards shaped like the lists', while they first load (design 11.1). */
@Composable
internal fun ListsSkeleton(label: String = stringResource(Res.string.shopping_list_lists_loading)) {
    SkeletonGroup(contentDescription = label) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            repeat(SKELETON_CARDS) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3Point5),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                    ) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth(DETAIL_WIDTH).height(NhaSpacing.space3))
                        Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space1), shape = RoundedCornerShape(NhaRadius.full))
                    }
                }
            }
        }
    }
}

/** Room under the last card, so the New list button covers none of it. */
private val FAB_ROOM = NhaSpacing.space24

private const val SKELETON_CARDS = 3
private const val TITLE_WIDTH = 0.5f
private const val DETAIL_WIDTH = 0.35f
