package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_down
import com.nothomealone.resources.ic_arrow_down_to_line
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_arrow_up_to_line
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.shopping_list_category_order_title
import com.nothomealone.resources.shopping_list_order_screen_find
import com.nothomealone.resources.shopping_list_order_screen_first
import com.nothomealone.resources.shopping_list_order_screen_getting
import com.nothomealone.resources.shopping_list_order_screen_last
import com.nothomealone.resources.shopping_list_order_screen_load_failed
import com.nothomealone.resources.shopping_list_order_screen_move_down
import com.nothomealone.resources.shopping_list_order_screen_move_up
import com.nothomealone.resources.shopping_list_order_screen_needs_connection
import com.nothomealone.resources.shopping_list_order_screen_no_match
import com.nothomealone.resources.shopping_list_order_screen_position
import com.nothomealone.resources.shopping_list_order_screen_position_only
import com.nothomealone.resources.shopping_list_order_screen_status
import com.nothomealone.resources.shopping_list_order_screen_view_only
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DragHandle
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Category order, pushed from the lists: [CategoryOrderContent] wired to [viewModel]. */
@Composable
internal fun CategoryOrderScreen(
    navigator: ShellNavigator,
    viewModel: CategoryOrderViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    CategoryOrderContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            CategoryOrderActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onReorder = viewModel::onReorder,
                onMove = viewModel::onMove,
            ),
    )
}

/** What the screen's controls do: [CategoryOrderScreen] wires them; tests pass only those they follow. */
internal class CategoryOrderActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onReorder: (List<Category>, moved: Category) -> Unit = { _, _ -> },
    val onMove: (Category, by: Int) -> Unit = { _, _ -> },
)

/**
 * The categories in the family's order, as drawn from [uiState]. A member who may change it drags a row by its
 * handle, or taps it to move it from the dock. Offline, and for a member who may not change it, there are no
 * handles and the row's panel says why.
 */
@Composable
internal fun CategoryOrderContent(
    uiState: CategoryOrderUiState,
    actions: CategoryOrderActions,
    snackbar: SnackbarHostState,
) {
    val find = rememberFindText()
    var opened by remember { mutableStateOf<Category?>(null) }
    ScreenLayout(
        title = stringResource(Res.string.shopping_list_category_order_title),
        status =
            shoppingStatus(
                state = uiState.order,
                offline = uiState.offline,
                fromOfflineCopy = false,
                outbox = uiState.outbox,
                loading = stringResource(Res.string.shopping_list_order_screen_getting),
                ready = { stringResource(Res.string.shopping_list_order_screen_status) },
            ),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                panel =
                    opened?.let { movePanel(it, uiState, actions.onMove, onClose = { opened = null }) }
                        ?: if (find.open && uiState.order is LoadState.Content) {
                            foundPanel(find, uiState.categories, onOpen = { opened = it })
                        } else {
                            null
                        },
            ) {
                if (uiState.order is LoadState.Error) {
                    TryAgainRow(actions.onRefresh)
                } else {
                    DockFieldRow(state = find.input, placeholder = stringResource(Res.string.shopping_list_order_screen_find))
                }
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            OrderBody(uiState, onOpen = { opened = it }, onReorder = actions.onReorder, padding = padding)
        }
    }
}

@Composable
private fun OrderBody(
    uiState: CategoryOrderUiState,
    onOpen: (Category) -> Unit,
    onReorder: (List<Category>, Category) -> Unit,
    padding: PaddingValues,
) {
    when (val order = uiState.order) {
        LoadState.Loading -> {
            LoadingRows()
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_list_ordered,
                title = stringResource(Res.string.shopping_list_order_screen_load_failed),
                text = stringResource(loadErrorReason(order.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                if (uiState.canChange) {
                    ReorderableCategories(order.data, onOpen, onReorder)
                } else {
                    order.data.forEach { CategoryRow(it, onOpen) }
                }
            }
        }
    }
}

@Composable
private fun CategoryRow(
    category: Category,
    onOpen: (Category) -> Unit,
    handle: (@Composable () -> Unit)? = null,
) {
    ScreenRow(
        title = stringResource(categoryName(category)),
        lead = { LeadTile(categoryIcon(category)) },
        trailing = handle,
        onClick = { onOpen(category) },
    )
}

/**
 * The categories with their handles. While a row is dragged it follows the finger above the others, and passing
 * half a neighbour swaps the two; letting go saves the order shown, and a cancelled drag puts it back.
 */
@Composable
private fun ReorderableCategories(
    order: List<Category>,
    onOpen: (Category) -> Unit,
    onReorder: (List<Category>, Category) -> Unit,
) {
    var shown by remember(order) { mutableStateOf(order) }
    var dragged by remember { mutableStateOf<Category?>(null) }
    var offset by remember { mutableFloatStateOf(0f) }
    var rowHeight by remember { mutableIntStateOf(0) }
    val currentOrder by rememberUpdatedState(order)

    fun drag(
        category: Category,
        by: Float,
    ) {
        offset += by
        val index = shown.indexOf(category)
        val half = rowHeight / 2f
        val to =
            when {
                offset > half && index < shown.lastIndex -> index + 1
                offset < -half && index > 0 -> index - 1
                else -> return
            }
        shown = shown.toMutableList().apply { add(to, removeAt(index)) }
        offset -= (to - index) * rowHeight
    }

    fun endDrag(
        category: Category,
        keep: Boolean,
    ) {
        dragged = null
        offset = 0f
        if (keep) onReorder(shown, category) else shown = currentOrder
    }

    shown.forEach { category ->
        key(category) {
            val lifted = dragged == category
            Box(
                modifier =
                    Modifier
                        .onSizeChanged { rowHeight = it.height }
                        .zIndex(if (lifted) 1f else 0f)
                        .graphicsLayer { translationY = if (lifted) offset else 0f }
                        .background(NhaTheme.colors.page),
            ) {
                CategoryRow(category, onOpen) {
                    DragHandle(
                        onStart = {
                            dragged = category
                            offset = 0f
                        },
                        onDrag = { drag(category, it) },
                        onEnd = { keep -> endDrag(category, keep) },
                    )
                }
            }
        }
    }
}

/** Where [category] is, and the moves from there; who can't move it now sees why. */
@Composable
private fun movePanel(
    category: Category,
    uiState: CategoryOrderUiState,
    onMove: (Category, by: Int) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val name = stringResource(categoryName(category))
    val index = uiState.categories.indexOf(category)
    val last = uiState.categories.lastIndex
    val position = (index + 1).toString()
    val count = uiState.categories.size.toString()

    fun move(by: Int): () -> Unit =
        {
            onClose()
            onMove(category, by)
        }
    return DockPanel(key = "category-move", title = name, onClose = onClose) {
        if (uiState.canChange) {
            PanelTitle(name, supporting = stringResource(Res.string.shopping_list_order_screen_position, position, count))
            OptionTiles(
                listOfNotNull(
                    OptionTile(
                        label = stringResource(Res.string.shopping_list_order_screen_move_up),
                        icon = Res.drawable.ic_arrow_up,
                        onClick = move(-1),
                    ).takeIf { index > 0 },
                    OptionTile(
                        label = stringResource(Res.string.shopping_list_order_screen_move_down),
                        icon = Res.drawable.ic_arrow_down,
                        onClick = move(1),
                    ).takeIf { index < last },
                    OptionTile(
                        label = stringResource(Res.string.shopping_list_order_screen_first),
                        icon = Res.drawable.ic_arrow_up_to_line,
                        onClick = move(-index),
                    ).takeIf { index > 0 },
                    OptionTile(
                        label = stringResource(Res.string.shopping_list_order_screen_last),
                        icon = Res.drawable.ic_arrow_down_to_line,
                        onClick = move(last - index),
                    ).takeIf { index < last },
                ),
            )
        } else {
            PanelTitle(name, supporting = stringResource(Res.string.shopping_list_order_screen_position_only, position, count))
            PanelText(
                stringResource(
                    if (uiState.permissions.mayChangeCategoryOrder) {
                        Res.string.shopping_list_order_screen_needs_connection
                    } else {
                        Res.string.shopping_list_order_screen_view_only
                    },
                ),
            )
        }
    }
}

/** Over the field while the member types: the categories of that name. */
@Composable
private fun foundPanel(
    find: FindText,
    order: List<Category>,
    onOpen: (Category) -> Unit,
): DockPanel {
    val found = order.filter { stringResource(categoryName(it)).contains(find.text, ignoreCase = true) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "category-found",
        title = stringResource(Res.string.shopping_list_order_screen_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        found.forEach { category ->
            CategoryRow(
                category = category,
                onOpen = {
                    find.clear()
                    onOpen(it)
                },
            )
        }
        if (found.isEmpty()) NoMatchText(stringResource(Res.string.shopping_list_order_screen_no_match))
    }
}
