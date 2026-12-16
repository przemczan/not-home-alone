package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevrons_up_down
import com.nothomealone.resources.shopping_list_category_order_description
import com.nothomealone.resources.shopping_list_category_order_load_failed
import com.nothomealone.resources.shopping_list_category_order_loading
import com.nothomealone.resources.shopping_list_category_order_move_down
import com.nothomealone.resources.shopping_list_category_order_move_up
import com.nothomealone.resources.shopping_list_category_order_title
import com.nothomealone.resources.shopping_list_category_order_view_only
import com.nothomealone.settings.RowDivider
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.states.ScreenState
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Category order (design 6.5), pushed from the lists: [CategoryOrderContent] wired to [viewModel]. */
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
    val onReorder: (List<Category>) -> Unit = {},
    val onMove: (Category, by: Int) -> Unit = { _, _ -> },
)

/**
 * The categories in the family's order, as drawn from [uiState]. A member who may change it long-presses
 * a row's handle and drags the row to its place; screen readers offer "Move <name> up" and "down" on each
 * row instead. Offline the handles are off and the screen says "Needs a connection"; a member who may not
 * change it is told so.
 */
@Composable
internal fun CategoryOrderContent(
    uiState: CategoryOrderUiState,
    actions: CategoryOrderActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.shopping_list_category_order_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.order,
                errorTitle = stringResource(Res.string.shopping_list_category_order_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { CategoryOrderSkeleton() },
            ) { order ->
                val mayChange = uiState.permissions.mayChangeCategoryOrder
                Column(
                    modifier =
                        Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .windowInsetsPadding(WindowInsets.navigationBars)
                            .padding(NhaSpacing.space4),
                    verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                ) {
                    ScreenIntro(
                        text = stringResource(Res.string.shopping_list_category_order_description),
                        needsConnection = mayChange && uiState.offline,
                    )
                    if (!mayChange) {
                        Text(
                            text = stringResource(Res.string.shopping_list_category_order_view_only),
                            style = NhaTheme.typography.bodySm,
                            color = NhaTheme.colors.subtleForeground,
                            modifier = Modifier.padding(horizontal = NhaSpacing.space1),
                        )
                    }
                    ReorderableCategories(
                        order = order,
                        mayChange = mayChange,
                        enabled = uiState.canChange,
                        actions = actions,
                    )
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/**
 * The categories in a card. While a row is dragged it follows the finger above the others, and passing
 * half a neighbour swaps the two; letting go saves the order shown, and a cancelled drag puts it back.
 */
@Composable
private fun ReorderableCategories(
    order: List<Category>,
    mayChange: Boolean,
    enabled: Boolean,
    actions: CategoryOrderActions,
) {
    var shown by remember(order) { mutableStateOf(order) }
    var dragged by remember { mutableStateOf<Category?>(null) }
    var offset by remember { mutableFloatStateOf(0f) }
    var rowHeight by remember { mutableIntStateOf(0) }
    val currentOrder by rememberUpdatedState(order)
    val onReorder by rememberUpdatedState(actions.onReorder)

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

    fun endDrag(save: Boolean) {
        dragged = null
        offset = 0f
        if (save) onReorder(shown) else shown = currentOrder
    }

    Card(modifier = Modifier.fillMaxWidth()) {
        shown.forEachIndexed { index, category ->
            key(category) {
                val lifted = dragged == category
                Column(
                    modifier =
                        Modifier
                            .onSizeChanged { rowHeight = it.height }
                            .zIndex(if (lifted) 1f else 0f)
                            .graphicsLayer { translationY = if (lifted) offset else 0f }
                            .background(NhaTheme.colors.card),
                ) {
                    if (index > 0) RowDivider()
                    CategoryRow(
                        category = category,
                        index = index,
                        count = shown.size,
                        mayChange = mayChange,
                        enabled = enabled,
                        onMove = actions.onMove,
                        handle = {
                            DragHandle(
                                enabled = enabled,
                                onStart = {
                                    dragged = category
                                    offset = 0f
                                },
                                onDrag = { drag(category, it) },
                                onEnd = ::endDrag,
                            )
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun CategoryRow(
    category: Category,
    index: Int,
    count: Int,
    mayChange: Boolean,
    enabled: Boolean,
    onMove: (Category, Int) -> Unit,
    handle: @Composable () -> Unit,
) {
    val name = stringResource(categoryName(category))
    val moveUp = stringResource(Res.string.shopping_list_category_order_move_up, name)
    val moveDown = stringResource(Res.string.shopping_list_category_order_move_down, name)
    val moves =
        if (enabled) {
            listOfNotNull(
                CustomAccessibilityAction(moveUp) { onMove(category, -1).let { true } }.takeIf { index > 0 },
                CustomAccessibilityAction(moveDown) { onMove(category, 1).let { true } }.takeIf { index < count - 1 },
            )
        } else {
            emptyList()
        }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .semantics(mergeDescendants = true) { customActions = moves }
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = name, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground, modifier = Modifier.weight(1f))
        if (mayChange) handle()
    }
}

/** The row's handle: a long-press lifts the row and a drag moves it; [onEnd] says whether to keep where it was let go. */
@Composable
private fun DragHandle(
    enabled: Boolean,
    onStart: () -> Unit,
    onDrag: (Float) -> Unit,
    onEnd: (save: Boolean) -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    val start by rememberUpdatedState(onStart)
    val move by rememberUpdatedState(onDrag)
    val end by rememberUpdatedState(onEnd)
    Box(
        modifier =
            Modifier
                .size(MinimumTouchTarget)
                .offlineDisabled(!enabled)
                .then(
                    if (enabled) {
                        Modifier.pointerInput(Unit) {
                            detectDragGesturesAfterLongPress(
                                onDragStart = {
                                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    start()
                                },
                                onDrag = { change, amount ->
                                    change.consume()
                                    move(amount.y)
                                },
                                onDragEnd = { end(true) },
                                onDragCancel = { end(false) },
                            )
                        }
                    } else {
                        Modifier
                    },
                ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon = Res.drawable.ic_chevrons_up_down,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = NhaTheme.colors.subtleForeground,
        )
    }
}

/** A card of rows, while the order first loads (design 11.1). */
@Composable
private fun CategoryOrderSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.shopping_list_category_order_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            repeat(SKELETON_ROWS) { Skeleton(modifier = Modifier.fillMaxWidth(ROW_WIDTH).height(NhaSpacing.space4)) }
        }
    }
}

private const val SKELETON_ROWS = 6
private const val ROW_WIDTH = 0.5f
