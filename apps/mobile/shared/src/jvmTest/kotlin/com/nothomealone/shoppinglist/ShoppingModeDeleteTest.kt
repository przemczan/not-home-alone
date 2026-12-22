package com.nothomealone.shoppinglist

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shoppinglist.ui.ShoppingListViewModel
import com.nothomealone.shoppinglist.ui.ShoppingModeScreen
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** Where deleting the list leaves the member, on [ShoppingModeScreen] wired to its view model over fakes. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class ShoppingModeDeleteTest {
    // Still loading, so the screen asks Koin for no other module's actions on the list.
    private val repository = FakeShoppingRepository().apply { listState.value = LoadState.Loading }
    private val directory = Files.createTempDirectory("shopping-mode-delete-test")
    private val storeScope = CoroutineScope(Dispatchers.IO)
    private var backs = 0

    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun back() {
                backs++
            }
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
        storeScope.cancel()
        directory.toFile().deleteRecursively()
    }

    private fun backsOnceDeleted(overList: Boolean): Int {
        runComposeUiTest {
            val preferences =
                DevicePreferences(
                    PreferenceDataStoreFactory.createWithPath(scope = storeScope) {
                        directory.resolve("device_preferences.preferences_pb").toOkioPath()
                    },
                )
            val model =
                ShoppingListViewModel(
                    listId = "l2",
                    repository = repository,
                    membersRepository = FakeMembersRepository(),
                    offlineState = OfflineState(JvmNetworkMonitor()),
                    preferences = preferences,
                    appScope = AppScope(),
                )
            setContent {
                NhaTheme { ShoppingModeScreen(listId = "l2", overList = overList, navigator = navigator, viewModel = model) }
            }
            waitForIdle()

            model.listActions.onDelete(ShoppingStates.list("l2", "Weekly shop"))
            waitForIdle()
        }
        return backs
    }

    @Test
    fun openedFromTheListItGoesBackPastTheListToo() = assertEquals(2, backsOnceDeleted(overList = true))

    @Test
    fun openedFromTheListsItGoesBackToThem() = assertEquals(1, backsOnceDeleted(overList = false))
}
