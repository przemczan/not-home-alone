package com.nothomealone.shoppinglist.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.shopping_list_offline_sending
import com.nothomealone.resources.shopping_list_today_add_to
import com.nothomealone.resources.shopping_list_today_item
import com.nothomealone.resources.shopping_list_today_item_in
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ListScreenData
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShownList
import com.nothomealone.shoppinglist.ui.ItemSheet
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListUiState
import com.nothomealone.shoppinglist.ui.rememberItemSheetState
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.offlineStatus
import kotlinx.coroutines.flow.first
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock

/** The shopping list on Today: no rows, only what is being sent or waits to be sent, for the status line. */
internal object ShoppingTodaySection : TodaySection {
    override val order: Int = 0

    @Composable
    override fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent {
        val viewModel: ShoppingTodayViewModel = koinViewModel()
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        return TodaySectionContent(state = TodaySectionState.Empty, status = shoppingTodayStatus(uiState))
    }
}

/** "Sending {{count}} changes…", else offline with changes waiting how many; null otherwise. */
@Composable
internal fun shoppingTodayStatus(uiState: ShoppingTodayUiState): ScreenStatus? {
    val sending = uiState.outbox.sending
    return when {
        sending is OutboxSending.Sending -> {
            ScreenStatus(
                text = pluralStringResource(Res.plurals.shopping_list_offline_sending, sending.count, sending.count),
                dot = StatusDot.Live,
            )
        }

        uiState.offline && uiState.outbox.waiting > 0 -> {
            offlineStatus(toSend = uiState.outbox.waiting)
        }

        else -> {
            null
        }
    }
}

/** An item from Today: typed, or with the full new item sheet, into [ShoppingTodayUiState.addingTo]. */
internal object ShoppingTodayAdding : TodayAdding {
    override val order: Int = 1
    override val label: StringResource = Res.string.shopping_list_today_item
    override val icon: DrawableResource = Res.drawable.ic_shopping_basket
    override val worksOffline: Boolean = true

    @Composable
    override fun Form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ) {
        val viewModel: ShoppingTodayViewModel = koinViewModel()
        // Kept once chosen: a list made or pinned meanwhile must not move the item elsewhere.
        var chosen by remember { mutableStateOf<ShoppingList?>(null) }
        LaunchedEffect(viewModel) {
            val list = viewModel.uiState.first { it.lists !is LoadState.Loading }.addingTo
            if (list == null) {
                navigator.openModule(ModuleKeys.SHOPPING_LIST)
                onClosed()
            } else {
                chosen = list
            }
        }
        chosen?.let { NewItemSheet(it, viewModel, snackbar, onClosed) }
    }

    @Composable
    override fun typed(navigator: ShellNavigator): TodayTypedAdding? = typedItem(koinViewModel())
}

/** What a typed line becomes: an item in the list [viewModel] adds to; null while there is none. */
@Composable
internal fun typedItem(viewModel: ShoppingTodayViewModel): TodayTypedAdding? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val list = uiState.addingTo ?: return null
    return TodayTypedAdding(
        label = stringResource(Res.string.shopping_list_today_item_in, list.name),
        sendLabel = stringResource(Res.string.shopping_list_today_add_to, list.name),
    ) { text -> viewModel.addTyped(list, text) }
}

/** The list screen's new item sheet over Today, on [list]; [onClosed] once it is off screen. */
@Composable
private fun NewItemSheet(
    list: ShoppingList,
    viewModel: ShoppingTodayViewModel,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
) {
    val sheet = rememberItemSheetState()
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val order by viewModel.categoryOrder.collectAsStateWithLifecycle(initialValue = LoadState.Loading)
    LaunchedEffect(sheet) {
        sheet.openNew("")
        snapshotFlow { sheet.target }.first { it == null }
        onClosed()
    }
    // A new item needs the list only, not its items, so it opens offline for a list never loaded too.
    val data =
        remember(list) {
            LoadState.Content(ListScreenData(ShownList(list, emptyList()), fromOfflineCopy = false), Clock.System.now())
        }
    ItemSheet(
        state = sheet,
        uiState =
            ShoppingListUiState(
                list = data,
                categoryOrder = (order as? LoadState.Content)?.data ?: Category.entries,
                permissions = uiState.permissions,
            ),
        actions = ShoppingListActions(onAdd = { viewModel.addFromSheet(list, it, snackbar) }),
    )
}
