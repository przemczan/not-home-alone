package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.NavGraphBuilder
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.shell.placepicker.offeredPlacePicker
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Which place picker the shell offers a form (docs/modules/decisions/0019), as the web's usePlacePicker. */
class PlacePickerTest {
    private val picker = TestPicker(ModulePermission.View)
    private val places = TestEntry("places", picker)
    private val other = TestEntry("other", null)

    private fun open(permission: ModulePermission) = ModuleAccess.Open(permission)

    @Test
    fun offersNoneWhileTheModulesLoad() {
        assertNull(offeredPlacePicker(listOf(places), null))
    }

    @Test
    fun offersNoneWhileTheOfferingModuleIsOffOrOutOfReach() {
        listOf(ModuleAccess.SwitchedOff, ModuleAccess.NotAvailable).forEach { access ->
            assertNull(offeredPlacePicker(listOf(places), mapOf("places" to access)), "with $access")
        }
        assertNull(offeredPlacePicker(listOf(places), emptyMap()))
    }

    @Test
    fun offersThePickerToAMemberWhosePermissionMeetsItsNeeds() {
        assertEquals(picker, offeredPlacePicker(listOf(other, places), mapOf("places" to open(ModulePermission.View))))
        assertEquals(picker, offeredPlacePicker(listOf(places), mapOf("places" to open(ModulePermission.Edit))))
    }

    @Test
    fun offersNoneBelowThePermissionThePickerNeeds() {
        val needsEdit = TestEntry("places", TestPicker(ModulePermission.Edit))

        assertNull(offeredPlacePicker(listOf(needsEdit), mapOf("places" to open(ModulePermission.View))))
    }

    @Test
    fun offersTheFirstOpenModulesPicker() {
        val closed = TestEntry("closed", TestPicker(ModulePermission.View))
        val access = mapOf("closed" to ModuleAccess.SwitchedOff, "places" to open(ModulePermission.View))

        assertEquals(picker, offeredPlacePicker(listOf(closed, places), access))
    }

    private class TestPicker(
        override val needs: ModulePermission,
    ) : PlacePickerSlot {
        @Composable
        override fun Picker(
            label: String,
            value: StoredLink?,
            onChange: (StoredLink?) -> Unit,
            modifier: Modifier,
            error: String?,
        ) = Unit
    }

    private class TestEntry(
        override val key: String,
        override val placePicker: PlacePickerSlot?,
    ) : ModuleEntry {
        override val tab: ModuleTab? = null
        override val rootRoute: Any = key

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
    }
}
