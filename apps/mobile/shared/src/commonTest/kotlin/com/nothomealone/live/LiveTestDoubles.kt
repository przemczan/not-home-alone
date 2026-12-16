package com.nothomealone.live

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.SessionEnded
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TabPlace
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_catalogue_bottom_bar_shopping
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.concurrent.Volatile
import kotlin.random.Random

const val ITEM_TICKED = "shopping-list.item-ticked"
const val LISTS_QUERY = "shopping-list/lists"

/** The shopping list as far as the socket sees it: one event type, which invalidates its lists. */
object ShoppingListEntry : ModuleEntry {
    override val key = ModuleKeys.SHOPPING_LIST
    override val tab = ModuleTab(Res.string.mobile_catalogue_bottom_bar_shopping, Res.drawable.ic_shopping_cart, TabPlace.Bar, 0)
    override val rootRoute = "shopping-list"

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit

    override val liveEvents = setOf(ITEM_TICKED)
    override val invalidations = mapOf(ITEM_TICKED to setOf(LISTS_QUERY))
}

class FakeNetworkMonitor : NetworkMonitor {
    override val network = MutableStateFlow<String?>("wifi-1")
}

class FakeAppForeground : AppForeground {
    override val inForeground = MutableStateFlow(true)
}

class RecordingSessionEnded : SessionEnded {
    // Read by the socket test's thread while the client's calls it on another.
    @Volatile
    var calls = 0

    override suspend fun sessionEnded() {
        calls += 1
    }
}

/** Always the lowest jitter: each reconnect waits half its step. */
object LowestRandom : Random() {
    override fun nextBits(bitCount: Int): Int = 0
}
