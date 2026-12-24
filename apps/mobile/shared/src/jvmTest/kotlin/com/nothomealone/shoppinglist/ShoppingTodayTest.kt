package com.nothomealone.shoppinglist

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.ui.today.ShoppingTodayViewModel
import com.nothomealone.shoppinglist.ui.today.shoppingTodayStatus
import com.nothomealone.shoppinglist.ui.today.typedItem
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** Today's shopping list: a typed item goes to the first list offline, and the status line says it waits. */
@OptIn(ExperimentalTestApi::class)
class ShoppingTodayTest {
    @Test
    fun aTypedItemGoesToTheFirstListOfflineAndTheStatusSaysItWaits() =
        runComposeUiTest {
            val repository =
                FakeShoppingRepository(
                    lists =
                        listOf(
                            ShoppingStates.list(id = "l1", name = "Hardware"),
                            ShoppingStates.list(id = "l2", name = "Weekly shop", pinned = true),
                        ),
                )
            repository.waitingChangeCount.value = 1
            val network = JvmNetworkMonitor().apply { network.value = null }
            val viewModel = ShoppingTodayViewModel(repository, OfflineState(network))
            var said: String? = null
            setContent {
                NhaTheme {
                    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                    shoppingTodayStatus(uiState)?.let { Text(it.text) }
                    typedItem(viewModel)?.let { typed ->
                        Text(typed.label)
                        LaunchedEffect(Unit) { said = typed.add(" Candles ") }
                    }
                }
            }

            waitFor(hasText("Item in Weekly shop"))
            waitFor(hasText("1 change to send", substring = true))
            waitUntil(timeoutMillis = 5_000) { said != null }

            assertEquals("Candles added to Weekly shop", said)
            assertEquals(listOf("addItem l2 ${NewItem("Candles")}"), repository.calls)
        }
}
