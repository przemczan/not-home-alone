package com.nothomealone.shoppinglist.ui.today

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
import com.nothomealone.resources.shopping_list_item_add
import com.nothomealone.resources.shopping_list_item_discard
import com.nothomealone.resources.shopping_list_item_discard_body
import com.nothomealone.resources.shopping_list_item_discard_title
import com.nothomealone.resources.shopping_list_item_keep_editing
import com.nothomealone.resources.shopping_list_item_new_title
import com.nothomealone.resources.shopping_list_offline_sending
import com.nothomealone.resources.shopping_list_today_add_to
import com.nothomealone.resources.shopping_list_today_item
import com.nothomealone.resources.shopping_list_today_item_in
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.OutboxSending
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.ui.ItemDraft
import com.nothomealone.shoppinglist.ui.ItemForm
import com.nothomealone.shoppinglist.ui.ItemFormFields
import com.nothomealone.shoppinglist.ui.newItemOf
import com.nothomealone.shoppinglist.ui.quantityLanguage
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberBottomSheetState
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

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

/** A new item's form over Today, for [list]; [onClosed] once it is off screen. With something typed, closing asks first. */
@Composable
private fun NewItemSheet(
    list: ShoppingList,
    viewModel: ShoppingTodayViewModel,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState(fullHeight = true)
    val order by viewModel.categoryOrder.collectAsStateWithLifecycle(initialValue = LoadState.Loading)
    val language = quantityLanguage()
    val form = remember { ItemForm(ItemDraft.new("", language)) }
    var discarding by remember { mutableStateOf(false) }

    fun add() {
        val fields = form.fields ?: return
        viewModel.addFromSheet(list, newItemOf(fields), snackbar)
        scope.launch { sheet.hide() }
    }
    LaunchedEffect(sheet) { sheet.show() }
    BottomSheet(
        state = sheet,
        onDismiss = onClosed,
        title = stringResource(Res.string.shopping_list_item_new_title),
        dismissable = !form.changed,
        onDismissBlocked = { discarding = true },
        footer = {
            Button(
                text = stringResource(Res.string.shopping_list_item_add),
                onClick = ::add,
                enabled = form.fields != null,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        ItemFormFields(
            form = form,
            categoryOrder = (order as? LoadState.Content)?.data ?: Category.entries,
            onDone = ::add,
            focusOnOpen = true,
        )
    }
    Dialog(
        visible = discarding,
        title = stringResource(Res.string.shopping_list_item_discard_title),
        text = stringResource(Res.string.shopping_list_item_discard_body),
        confirm =
            DialogAction(stringResource(Res.string.shopping_list_item_discard)) {
                discarding = false
                scope.launch { sheet.hide() }
            },
        dismiss = DialogAction(stringResource(Res.string.shopping_list_item_keep_editing)) { discarding = false },
        destructive = true,
    )
}
