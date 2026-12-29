package com.nothomealone.shell.itemactions

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TestModules
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_send_to_chat_action
import com.nothomealone.resources.ic_send
import com.nothomealone.shell.ShellNavigator

/**
 * Chat's "Send to chat" as a module's item menu sees it through the shell: its label and icon, needing Edit.
 * Its sheet records the item it opened on, so a test sees what the menu passed.
 */
class FakeSendToChat : ItemActionSlot {
    override val label = Res.string.chat_send_to_chat_action
    override val icon = Res.drawable.ic_send
    override val needs = ModulePermission.Edit

    /** The items its sheet opened on, in order. */
    val openedOn = mutableListOf<ActionItem>()

    @Composable
    override fun Sheet(host: ItemActionSheetHost) {
        if (openedOn.lastOrNull() !== host.item) openedOn += host.item
    }
}

/**
 * The shell's [ItemActionRouter] with chat registered as offering [action], chat on with Edit unless [chatOn] is
 * false, and the phone online unless [network] is set to null.
 */
fun fakeItemActionRouter(
    action: ItemActionSlot = FakeSendToChat(),
    chatOn: Boolean = true,
    network: FakeNetworkMonitor = FakeNetworkMonitor(),
): ItemActionRouter {
    val chat = OfferingEntry(ModuleKeys.CHAT, action)
    val modules =
        listOf(ListModules200ResponseModulesInner(key = ModuleKeys.CHAT, on = chatOn, requires = emptyList(), permission = Permission.edit))
    return ItemActionRouter(EnabledModules(QueryCache(), { listOf(chat) }) { modules }, network)
}

/** A navigator that goes nowhere, for an item's screen under test. */
object NoNavigation : ShellNavigator {
    override fun push(route: Any) = Unit

    override fun back() = Unit

    override fun openModule(moduleKey: String) = Unit

    override fun openNotifications() = Unit

    override fun openLink(path: String) = Unit
}

private class OfferingEntry(
    override val key: String,
    override val itemAction: ItemActionSlot,
) : ModuleEntry {
    override val tab: ModuleTab = TestModules.chat.tab
    override val rootRoute: Any = key

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
}
