package com.nothomealone.shoppinglist.ui.justsayit

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.SuggestedChoice
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.Suggestion
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_fields_choose_list
import com.nothomealone.resources.common_just_say_it_fields_list
import com.nothomealone.resources.common_just_say_it_fields_name
import com.nothomealone.resources.common_just_say_it_kinds_shopping_item
import com.nothomealone.resources.common_just_say_it_lists_failed
import com.nothomealone.resources.common_just_say_it_no_lists
import com.nothomealone.resources.common_just_say_it_refused_list_archived
import com.nothomealone.resources.common_just_say_it_refused_list_gone
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.mobile_just_say_it_choose_list
import com.nothomealone.resources.mobile_just_say_it_keep_changes
import com.nothomealone.resources.mobile_just_say_it_last_list_first
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.DEFAULT_QUANTITY
import com.nothomealone.shoppinglist.data.ItemUnit
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.ui.ITEM_NAME_MAX_LENGTH
import com.nothomealone.shoppinglist.ui.ItemDraft
import com.nothomealone.shoppinglist.ui.ItemFields
import com.nothomealone.shoppinglist.ui.ItemForm
import com.nothomealone.shoppinglist.ui.QuantityField
import com.nothomealone.shoppinglist.ui.UnitField
import com.nothomealone.shoppinglist.ui.amountText
import com.nothomealone.shoppinglist.ui.currentLists
import com.nothomealone.shoppinglist.ui.failureText
import com.nothomealone.shoppinglist.ui.formatQuantity
import com.nothomealone.shoppinglist.ui.newItemOf
import com.nothomealone.shoppinglist.ui.quantityLanguage
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import kotlin.uuid.Uuid

private const val LIST_ARCHIVED = "/problems/list-archived"
private const val LIST_GONE = "/problems/not-found"

/** The shopping list's part of "Just say it": an item for one of the member's lists. */
internal class ShoppingSuggestionSlot(
    private val repository: ShoppingRepository,
    private val preferences: DevicePreferences,
) : SuggestionSlot {
    override fun suggestedOf(suggestion: Suggestion): SuggestedThing? =
        (suggestion as? Suggestion.ShoppingItem)?.let { SuggestedItem(it, repository, preferences) }
}

/** The lists an item may go to, the one used last first; null while they load. */
private sealed interface ListsToAddTo {
    data object Failed : ListsToAddTo

    data class Known(
        val lists: List<ShoppingList>,
    ) : ListsToAddTo
}

/** The list "Just say it" added to before, once read; its [id] is null when there was none. */
private class LastList(
    val id: String?,
)

@Stable
private class SuggestedItem(
    suggestion: Suggestion.ShoppingItem,
    private val repository: ShoppingRepository,
    private val preferences: DevicePreferences,
) : SuggestedThing {
    override val kind: StringResource = Res.string.common_just_say_it_kinds_shopping_item
    override val icon: DrawableResource = Res.drawable.ic_shopping_basket

    private var item by mutableStateOf(
        ItemFields(
            name = suggestion.name,
            quantity = suggestion.quantity ?: DEFAULT_QUANTITY,
            unit = ItemUnit.of(suggestion.unit),
            category = Category.Default,
            note = null,
        ),
    )

    /** The list the member picked; null for the first there is. */
    private var pickedListId: String? by mutableStateOf(null)

    /** Lists the server turned the item away from, which the phone may still show a moment. */
    private var refusedListIds: Set<String> by mutableStateOf(emptySet())
    private var failure: String? by mutableStateOf(null)
    private var needsAnotherList by mutableStateOf(false)

    /** One for every try, so a try whose answer was lost doesn't add the item twice. */
    private val itemId = Uuid.random().toString()

    /** Read once, so the item keeps its list when another one is added elsewhere meanwhile. */
    private var lastList: LastList? = null

    private val listsToAddTo: Flow<ListsToAddTo?> =
        combine(repository.lists, repository.permissions, flow { emit(lastListId()) }) { lists, permissions, lastListId ->
            when (lists) {
                is LoadState.Content -> {
                    ListsToAddTo.Known(
                        currentLists(lists.data.lists).filter(permissions::mayChangeItems).sortedByDescending { it.id == lastListId },
                    )
                }

                is LoadState.Error -> {
                    ListsToAddTo.Failed
                }

                LoadState.Loading -> {
                    null
                }
            }
        }

    private suspend fun lastListId(): String? = (lastList ?: LastList(preferences.lastJustSayItList.first()).also { lastList = it }).id

    override val title: String get() = item.name

    @Composable
    override fun look(): SuggestedLook {
        val lists by listsToAddTo.collectAsStateWithLifecycle(null)
        val list = lists?.let(::listAmong)
        return SuggestedLook(
            supporting =
                listOfNotNull(list?.name, amountText(item.quantity, item.unit).ifEmpty { null })
                    .joinToString(" · ")
                    .ifEmpty { null },
            choice =
                SuggestedChoice(
                    question = null,
                    action = stringResource(Res.string.mobile_just_say_it_choose_list),
                    icon = Res.drawable.ic_shopping_basket,
                ).takeIf { needsAnotherList && list != null },
            failure = failure ?: missingListText(lists),
        )
    }

    /** Why there is no list for the item, once that is known. */
    @Composable
    private fun missingListText(lists: ListsToAddTo?): String? =
        when {
            lists is ListsToAddTo.Failed -> stringResource(Res.string.common_just_say_it_lists_failed)
            lists != null && listAmong(lists) == null -> stringResource(Res.string.common_just_say_it_no_lists)
            else -> null
        }

    private fun choicesAmong(lists: ListsToAddTo?): List<ShoppingList> =
        (lists as? ListsToAddTo.Known)?.lists.orEmpty().filterNot { it.id in refusedListIds }

    private fun listAmong(lists: ListsToAddTo): ShoppingList? {
        val choices = choicesAmong(lists)
        return choices.firstOrNull { it.id == pickedListId } ?: choices.firstOrNull()
    }

    @Composable
    override fun panel(
        choosing: Boolean,
        onClose: () -> Unit,
    ): DockPanel {
        val language = quantityLanguage()
        val form = remember { ItemForm(ItemDraft(item.name, formatQuantity(item.quantity, language), item.unit, item.category, note = "")) }
        val lists by listsToAddTo.collectAsStateWithLifecycle(null)
        val openedList = lists?.let(::listAmong)
        var newListId by remember { mutableStateOf<String?>(null) }
        val list = choicesAmong(lists).firstOrNull { it.id == newListId } ?: openedList

        fun keep() {
            item = form.fields ?: return
            pickedListId = list?.id
            failure = null
            needsAnotherList = false
            onClose()
        }
        val chooseList = stringResource(Res.string.common_just_say_it_fields_choose_list)
        return DockPanel(
            key = if (choosing) "just-say-it-list" else "just-say-it-item",
            title = if (choosing) chooseList else item.name,
            onClose = onClose,
            hasUnsavedChanges = form.changed || list?.id != openedList?.id,
            row = {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_just_say_it_keep_changes),
                    onClick = ::keep,
                    enabled = form.fields != null,
                )
            },
        ) {
            if (choosing) {
                PanelTitle(chooseList, supporting = item.name)
            } else {
                PanelNameField(
                    state = form.name,
                    placeholder = stringResource(Res.string.common_just_say_it_fields_name),
                    maxLength = ITEM_NAME_MAX_LENGTH,
                    onDone = ::keep,
                )
                QuantityField(form)
                if (form.opened.unit != null) UnitField(form)
                PanelLabel(stringResource(Res.string.common_just_say_it_fields_list))
            }
            Column {
                ChipRow {
                    choicesAmong(lists).forEach { choice ->
                        ChoiceChip(
                            text = choice.name,
                            selected = choice.id == list?.id,
                            onSelectedChange = { newListId = choice.id },
                            onlyOne = true,
                        )
                    }
                }
                missingListText(lists)?.let { PanelError(it) } ?: PanelHint(stringResource(Res.string.mobile_just_say_it_last_list_first))
            }
        }
    }

    override suspend fun add(): Boolean {
        failure = null
        needsAnotherList = false
        // Without a list the look says so by itself.
        val list = listsToAddTo.first { it != null }?.let(::listAmong) ?: return false
        return try {
            repository.addItemNow(list.id, itemId, newItemOf(item))
            preferences.setLastJustSayItList(list.id)
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            refused(list, exception)
            false
        }
    }

    private suspend fun refused(
        list: ShoppingList,
        exception: Exception,
    ) {
        val listRefused =
            when ((exception as? ApiProblemException)?.problem?.type) {
                LIST_ARCHIVED -> Res.string.common_just_say_it_refused_list_archived
                LIST_GONE -> Res.string.common_just_say_it_refused_list_gone
                else -> null
            }
        failure = listRefused?.let { getString(it, list.name) } ?: getString(failureText(exception))
        if (listRefused != null) {
            refusedListIds += list.id
            needsAnotherList = true
        }
    }
}
