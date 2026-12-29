package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TestModules
import com.nothomealone.modules.moduleAccessByKey
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_send_to_chat_action
import com.nothomealone.resources.ic_send
import com.nothomealone.shell.itemactions.offeredItemActions
import kotlin.test.Test
import kotlin.test.assertEquals

/** Which item actions the shell offers on an item (docs/mobile-app/decisions/0025), and the module access it reads. */
class ItemActionsTest {
    private val sendToChat = TestAction(ModulePermission.Edit)
    private val chat = TestEntry(ModuleKeys.CHAT, sendToChat)
    private val notes = TestEntry(ModuleKeys.NOTES, null)
    private val registered = listOf(chat, notes)

    private val chatEdit = mapOf(ModuleKeys.CHAT to ModuleAccess.Open(ModulePermission.Edit))

    @Test
    fun anOpenModuleOffersItsActionOnAnotherModulesSharedItem() {
        assertEquals(listOf(sendToChat), offeredItemActions(registered, chatEdit, ModuleKeys.NOTES, private = false))
    }

    @Test
    fun aPrivateItemIsOfferedOnlyTheActionsThatTakePrivateItems() {
        val remindMe = TestAction(ModulePermission.View, takesPrivateItems = true)
        val offering = registered + TestEntry(ModuleKeys.LOCATION, remindMe)
        val access = chatEdit + (ModuleKeys.LOCATION to ModuleAccess.Open(ModulePermission.View))

        assertEquals(listOf(remindMe), offeredItemActions(offering, access, ModuleKeys.TASKS, private = true))
    }

    @Test
    fun aModuleOffersNothingOnItsOwnItems() {
        assertEquals(emptyList(), offeredItemActions(registered, chatEdit, ModuleKeys.CHAT, private = false))
    }

    @Test
    fun nothingIsOfferedWhileTheOfferingModuleIsOffOutOfReachOrBelowTheNeededPermission() {
        listOf(
            ModuleAccess.SwitchedOff,
            ModuleAccess.NotAvailable,
            ModuleAccess.Open(ModulePermission.View),
        ).forEach { access ->
            assertEquals(
                emptyList(),
                offeredItemActions(registered, mapOf(ModuleKeys.CHAT to access), ModuleKeys.NOTES, private = false),
                "with chat $access",
            )
        }
        assertEquals(emptyList(), offeredItemActions(registered, emptyMap(), ModuleKeys.NOTES, private = false))
    }

    @Test
    fun aViewActionIsOfferedWithView() {
        val view = TestAction(ModulePermission.View)
        val offering = listOf(TestEntry(ModuleKeys.CHAT, view))

        val offered =
            offeredItemActions(
                offering,
                mapOf(ModuleKeys.CHAT to ModuleAccess.Open(ModulePermission.View)),
                ModuleKeys.NOTES,
                private = false,
            )

        assertEquals(listOf(view), offered)
    }

    @Test
    fun nothingIsOfferedWhileTheModulesLoad() {
        assertEquals(emptyList(), offeredItemActions(registered, null, ModuleKeys.NOTES, private = false))
    }

    @Test
    fun eachModulesAccessFollowsItsSwitchAndThePermission() {
        val access =
            moduleAccessByKey(
                listOf(
                    module(ModuleKeys.CHAT, on = true, Permission.edit),
                    module(ModuleKeys.NOTES, on = true, Permission.view),
                    module(ModuleKeys.TASKS, on = false, Permission.edit),
                    module(ModuleKeys.CALENDAR, on = false, Permission.none),
                    module(null, on = true, Permission.edit),
                ),
            )

        assertEquals(
            mapOf(
                ModuleKeys.CHAT to ModuleAccess.Open(ModulePermission.Edit),
                ModuleKeys.NOTES to ModuleAccess.Open(ModulePermission.View),
                ModuleKeys.TASKS to ModuleAccess.SwitchedOff,
                ModuleKeys.CALENDAR to ModuleAccess.NotAvailable,
            ),
            access,
        )
    }

    private fun module(
        key: String?,
        on: Boolean,
        permission: Permission,
    ) = ListModules200ResponseModulesInner(key = key, on = on, requires = emptyList(), permission = permission)

    private class TestAction(
        override val needs: ModulePermission,
        override val takesPrivateItems: Boolean = false,
    ) : ItemActionSlot {
        override val label = Res.string.chat_send_to_chat_action
        override val icon = Res.drawable.ic_send

        @Composable
        override fun Sheet(host: ItemActionSheetHost) = Unit
    }

    private class TestEntry(
        override val key: String,
        override val itemAction: ItemActionSlot?,
    ) : ModuleEntry {
        override val tab: ModuleTab = TestModules.tasks.tab
        override val rootRoute: Any = key

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
    }
}
