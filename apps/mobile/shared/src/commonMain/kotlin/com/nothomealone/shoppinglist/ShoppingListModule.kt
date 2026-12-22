package com.nothomealone.shoppinglist

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.ShellBanner
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_shell_tabs_shopping
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.ApiShoppingRepository
import com.nothomealone.shoppinglist.data.Outbox
import com.nothomealone.shoppinglist.data.OutboxSender
import com.nothomealone.shoppinglist.data.ShoppingQueries
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.ui.CategoryOrderViewModel
import com.nothomealone.shoppinglist.ui.OutboxSendingBanner
import com.nothomealone.shoppinglist.ui.ShoppingHistoryViewModel
import com.nothomealone.shoppinglist.ui.ShoppingListViewModel
import com.nothomealone.shoppinglist.ui.ShoppingListsViewModel
import com.nothomealone.shoppinglist.ui.today.ShoppingTodayAdding
import com.nothomealone.shoppinglist.ui.today.ShoppingTodaySection
import com.nothomealone.shoppinglist.ui.today.ShoppingTodayViewModel
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.bind
import org.koin.dsl.module

/** The shopping list's live event types (packages/contracts/src/shopping-list/events.ts). */
object ShoppingListEvents {
    const val LIST_CREATED = "shopping-list.list-created"
    const val LIST_RENAMED = "shopping-list.list-renamed"
    const val LIST_SHOWN = "shopping-list.list-shown"
    const val LIST_ARCHIVED = "shopping-list.list-archived"
    const val LIST_RESTORED = "shopping-list.list-restored"
    const val LIST_DELETED = "shopping-list.list-deleted"
    const val ITEM_ADDED = "shopping-list.item-added"
    const val ITEM_TICKED = "shopping-list.item-ticked"
    const val ITEM_UNTICKED = "shopping-list.item-unticked"
    const val ITEM_CHANGED = "shopping-list.item-changed"
    const val ITEM_DELETED = "shopping-list.item-deleted"
    const val BOUGHT_ITEMS_CLEARED = "shopping-list.bought-items-cleared"
    const val CATEGORY_ORDER_CHANGED = "shopping-list.category-order-changed"
}

/**
 * The shopping list in the shell (design 6): its tab, its screens, the live events it loads again on, and
 * its banner while the offline changes are sent.
 */
object ShoppingListModuleEntry : ModuleEntry {
    override val key: String = ModuleKeys.SHOPPING_LIST

    override val tab: ModuleTab = ModuleTab(Res.string.mobile_shell_tabs_shopping, Res.drawable.ic_shopping_cart, TabPlace.Bar, order = 1)

    override val rootRoute: Any = ShoppingListsRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = shoppingListGraph(navigator)

    override val banner: ShellBanner = OutboxSendingBanner

    override val todaySection: TodaySection = ShoppingTodaySection

    override val todayAdding: TodayAdding = ShoppingTodayAdding

    // The lists screen shows every list's counts, so any change to a list or an item loads both again.
    private val listsAndItems = setOf(ShoppingQueries.LISTS, ShoppingQueries.LISTS_OF_ITEMS)

    override val invalidations: Map<String, Set<String>> =
        listOf(
            ShoppingListEvents.LIST_CREATED,
            ShoppingListEvents.LIST_RENAMED,
            ShoppingListEvents.LIST_SHOWN,
            ShoppingListEvents.LIST_ARCHIVED,
            ShoppingListEvents.LIST_RESTORED,
            ShoppingListEvents.LIST_DELETED,
            ShoppingListEvents.ITEM_ADDED,
            ShoppingListEvents.ITEM_UNTICKED,
            ShoppingListEvents.ITEM_CHANGED,
            ShoppingListEvents.ITEM_DELETED,
            ShoppingListEvents.BOUGHT_ITEMS_CLEARED,
        ).associateWith { listsAndItems } +
            mapOf(
                // A tick on a shared list adds to the history the suggestions read.
                ShoppingListEvents.ITEM_TICKED to listsAndItems + ShoppingQueries.SUGGESTIONS,
                ShoppingListEvents.CATEGORY_ORDER_CHANGED to setOf(ShoppingQueries.CATEGORY_ORDER, ShoppingQueries.LISTS_OF_ITEMS),
                LiveProtocol.MODULE_SWITCHED to setOf(ShoppingQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(ShoppingQueries.ROOT),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    override fun routeForLink(link: AppLink): Any? =
        when (val segments = link.segmentsAfter(webPath)) {
            listOf(HISTORY_PATH) -> ShoppingHistoryRoute
            listOf(CATEGORIES_PATH) -> CategoryOrderRoute
            else -> segments.singleOrNull()?.let(::ShoppingListRoute)
        }

    private const val HISTORY_PATH = "history"
    private const val CATEGORIES_PATH = "categories"
}

val shoppingListModule: Module =
    module {
        single { ShoppingListModuleEntry } bind ModuleEntry::class
        single { get<AppDatabase>().offlineCopyDao() }
        single { get<AppDatabase>().outboxDao() }
        // Profile asks how many changes wait before signing out.
        single { Outbox(get(), get<AuthRepository>().session, get()) } bind QueuedChangesCounter::class
        single {
            OutboxSender(
                outbox = get(),
                outboxDao = get(),
                signedInApi = get(),
                httpClient = get(),
                session = get<AuthRepository>().session,
                networkMonitor = get(),
                queryCache = get(),
                clock = get(),
            )
        }
        single<ShoppingRepository> {
            ApiShoppingRepository(
                queryCache = get(),
                signedInApi = get(),
                offlineCopy = get(),
                outbox = get(),
                sender = get(),
                offlineState = get(),
                enabledModules = get(),
                session = get<AuthRepository>().session,
                clock = get(),
            )
        }
        // The lists screen and the archived lists share one ViewModel class, each screen its own instance.
        viewModel { ShoppingListsViewModel(get(), get()) }
        // Today's status line and adding an item from its dock.
        viewModel { ShoppingTodayViewModel(get(), get()) }
        // One list and its shopping mode, by the route's list id.
        viewModel { params -> ShoppingListViewModel(params.get(), get(), get(), get(), get()) }
        viewModel { ShoppingHistoryViewModel(get(), get()) }
        viewModel { CategoryOrderViewModel(get(), get()) }
    }
